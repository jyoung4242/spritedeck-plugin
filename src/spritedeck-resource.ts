import * as ex from "excalibur";
import {
  ObjectInstance,
  ObjectType,
  ObjectVariant,
  RectangleInstance,
  Room,
  SpriteDeckExport,
  SpriteDeckExportSchema,
  StampSchema,
  TileDefinition,
} from "./spritedeck-schema";

export interface IndexedTile {
  tileSetId: string;
  tileSetExportKey: string;
  imageSrc: string;
  tile: TileDefinition;
}

export interface SpriteDeckObjectContext {
  instance: ObjectInstance;
  objectType: ObjectType;
  variant?: ObjectVariant;
  indexedTile?: IndexedTile;
  room?: Room;
  documentId: string;
  customProperties: Record<string, unknown>;
}

export interface SpriteDeckRectangleContext {
  instance: RectangleInstance;
  indexedTile?: IndexedTile;
  room?: Room;
  documentId: string;
  solidTags: string[];
}

export type SpriteDeckObjectFactory = (ctx: SpriteDeckObjectContext) => ex.Actor | ex.Entity | void | null;

export interface SpriteDeckResourceOptions {
  path: string;
  solidTags?: string[];
  objectFactory?: SpriteDeckObjectFactory;
  resolveImageSrc?: (imageSrc: string) => string;
  /** Optional room-local vs world offset mode: "as-authored" keeps raw coordinates, "room-relative" adds room.x/room.y */
  coordinateMode?: "as-authored" | "room-relative";
}

export class SpriteDeckResource implements ex.Loadable<SpriteDeckExport> {
  public data!: SpriteDeckExport;
  public readonly path: string;
  private readonly solidTags: string[];
  private readonly objectFactory?: SpriteDeckObjectFactory;
  private readonly resolveImageSrc: (imageSrc: string) => string;
  private readonly coordinateMode: "as-authored" | "room-relative";

  private imageSourceCache = new Map<string, ex.ImageSource>();
  private tileIndex = new Map<string, IndexedTile>();
  private loaded = false;

  constructor(options: SpriteDeckResourceOptions) {
    this.path = options.path;
    this.solidTags = options.solidTags ?? ["solid", "wall", "floor"];
    this.objectFactory = options.objectFactory;
    this.resolveImageSrc = options.resolveImageSrc ?? (src => src);
    this.coordinateMode = options.coordinateMode ?? "as-authored";
  }

  public isLoaded = false;

  public async load(): Promise<SpriteDeckExport> {
    const response = await fetch(this.path);
    if (!response.ok) {
      throw new Error(`Failed to fetch SpriteDeck export "${this.path}": ${response.status} ${response.statusText}`);
    }
    const rawJson = await response.json();
    const parsed = SpriteDeckExportSchema.parse(rawJson);
    this.data = parsed;
    this.rebuildTileIndex(parsed);

    const imageSources: ex.ImageSource[] = [];
    for (const src of this.imageSourceCache.values()) {
      imageSources.push(src);
    }

    await Promise.all(
      imageSources.map(async img => {
        if (!img.isLoaded) {
          await img.load();
        }
      }),
    );

    this.isLoaded = true;
    return parsed;
  }

  private rebuildTileIndex(data: SpriteDeckExport): void {
    this.tileIndex.clear();
    this.imageSourceCache.clear();

    for (const [tileSetId, tileSet] of Object.entries(data.project.tileSets)) {
      const resolvedSrc = this.resolveImageSrc(tileSet.imageSrc);
      if (resolvedSrc && !this.imageSourceCache.has(resolvedSrc)) {
        this.imageSourceCache.set(resolvedSrc, new ex.ImageSource(resolvedSrc));
      }

      for (const tile of tileSet.tiles) {
        this.tileIndex.set(tile.id, {
          tileSetId,
          tileSetExportKey: tileSet.exportKey,
          imageSrc: tileSet.imageSrc,
          tile,
        });
      }
    }
  }

  private getImageSource(imageSrc: string): ex.ImageSource | undefined {
    const resolved = this.resolveImageSrc(imageSrc);
    return this.imageSourceCache.get(resolved);
  }

  /**
   * Builds a graphic for a tile definition, optionally tiling/sizing to targetWidth x targetHeight.
   * Passes targetWidth & targetHeight for both Rectangles and resizable Objects.
   */
  public buildTileGraphic(indexedTile: IndexedTile, targetWidth?: number, targetHeight?: number): ex.Graphic | undefined {
    const img = this.getImageSource(indexedTile.imageSrc);
    if (!img) return undefined;

    const firstFrame = indexedTile.tile.frames[0];
    const firstLayer = firstFrame?.layers[0];
    const slots = firstLayer?.slots ?? {};
    const rectTuple = slots.solo ?? slots.c ?? slots.tl ?? slots.h3m ?? slots.v3m;

    if (!rectTuple) return undefined;
    const [sx, sy, sw, sh] = rectTuple;
    const sprite = new ex.Sprite({
      image: img,
      sourceView: { x: sx, y: sy, width: sw, height: sh },
      destSize: {
        width: targetWidth && targetWidth > 0 ? targetWidth : sw,
        height: targetHeight && targetHeight > 0 ? targetHeight : sh,
      },
    });

    return sprite;
  }

  public getRooms(documentId?: string): Array<{ documentId: string; room: Room }> {
    if (!this.data) return [];
    const results: Array<{ documentId: string; room: Room }> = [];

    for (const [docId, doc] of Object.entries(this.data.documents)) {
      if (documentId && docId !== documentId) continue;

      for (const room of doc.rooms) {
        results.push({ documentId: docId, room });
      }
      for (const child of doc.children) {
        if ("type" in child && child.type === "Room") {
          results.push({ documentId: docId, room: child });
        }
      }
    }

    return results;
  }

  public instantiateRoom(scene: ex.Scene, roomNameOrId: string, documentId?: string): ex.Entity[] {
    const found = this.getRooms(documentId).find(entry => entry.room.id === roomNameOrId || entry.room.name === roomNameOrId);
    if (!found) {
      throw new Error(`Room "${roomNameOrId}" not found in SpriteDeck export.`);
    }
    return this.instantiateRoomEntities(scene, found.documentId, found.room);
  }

  public instantiateAll(scene: ex.Scene, documentId?: string): ex.Entity[] {
    if (!this.data) {
      throw new Error("SpriteDeckResource must be loaded before instantiating.");
    }

    const entities: ex.Entity[] = [];
    for (const [docId, doc] of Object.entries(this.data.documents)) {
      if (documentId && docId !== documentId) continue;

      for (const room of doc.rooms) {
        entities.push(...this.instantiateRoomEntities(scene, docId, room));
      }
      for (const child of doc.children) {
        if ("type" in child && child.type === "Room") {
          entities.push(...this.instantiateRoomEntities(scene, docId, child));
        } else if ("type" in child && child.type === "Object") {
          const ent = this.processObject(scene, docId, child, undefined);
          if (ent) entities.push(ent);
        } else if ("type" in child && child.type === "Rectangle") {
          const ent = this.processRectangle(scene, docId, child, undefined);
          if (ent) entities.push(ent);
        }
      }
      for (const obj of doc.objects) {
        const ent = this.processObject(scene, docId, obj, undefined);
        if (ent) entities.push(ent);
      }
      for (const rect of doc.rectangles) {
        const ent = this.processRectangle(scene, docId, rect, undefined);
        if (ent) entities.push(ent);
      }
    }

    return entities;
  }

  private instantiateRoomEntities(scene: ex.Scene, documentId: string, room: Room): ex.Entity[] {
    const entities: ex.Entity[] = [];

    for (const child of room.children) {
      if (child.type === "Object") {
        const ent = this.processObject(scene, documentId, child, room);
        if (ent) entities.push(ent);
      } else if (child.type === "Rectangle") {
        const ent = this.processRectangle(scene, documentId, child, room);
        if (ent) entities.push(ent);
      }
    }

    for (const rawStamp of room.stamps) {
      const parsedStamp = StampSchema.safeParse(rawStamp);
      if (parsedStamp.success) {
        const s = parsedStamp.data;
        const img = this.imageSourceCache.get(s.tileSetId) ?? [...this.imageSourceCache.values()][0];
        if (img) {
          const actor = new ex.Actor({
            x: (this.coordinateMode === "room-relative" ? room.x : 0) + s.x + s.width / 2,
            y: (this.coordinateMode === "room-relative" ? room.y : 0) + s.y + s.height / 2,
            width: s.width,
            height: s.height,
            collisionType: ex.CollisionType.PreventCollision,
          });
          actor.graphics.use(
            new ex.Sprite({
              image: img,
              sourceView: s.source,
              destSize: { width: s.width, height: s.height },
            }),
          );
          scene.add(actor);
          entities.push(actor);
        }
      }
    }

    return entities;
  }

  public processObject(scene: ex.Scene, documentId: string, obj: ObjectInstance, room?: Room): ex.Entity | null {
    if (!this.data || obj.isVisible === false) return null;

    const objectType = this.data.project.objectTypes[obj.objectTypeId];
    if (!objectType) return null;

    const variant = obj.variantId ? objectType.variants.find(v => v.id === obj.variantId) : objectType.variants[0];

    const tileId = variant?.tileId ?? null;
    const indexedTile = tileId ? this.tileIndex.get(tileId) : undefined;

    const offsetX = this.coordinateMode === "room-relative" && room ? room.x : 0;
    const offsetY = this.coordinateMode === "room-relative" && room ? room.y : 0;

    const ctx: SpriteDeckObjectContext = {
      instance: obj,
      objectType,
      variant,
      indexedTile,
      room,
      documentId,
      customProperties: obj.customProperties ?? {},
    };

    if (this.objectFactory) {
      const custom = this.objectFactory(ctx);
      if (custom) {
        scene.add(custom);
        return custom;
      }
      if (custom === null) {
        return null;
      }
    }

    const actor = new ex.Actor({
      name: obj.name || objectType.name || obj.id,
      x: offsetX + obj.x + obj.width / 2,
      y: offsetY + obj.y + obj.height / 2,
      width: obj.width,
      height: obj.height,
      collisionType: ex.CollisionType.Passive,
    });

    // Fix: pass obj.width and obj.height so resizable objects render across their full bounds
    const graphic = indexedTile ? this.buildTileGraphic(indexedTile, obj.width, obj.height) : undefined;

    if (graphic) {
      actor.graphics.use(graphic);
    }

    scene.add(actor);
    return actor;
  }

  public processRectangle(scene: ex.Scene, documentId: string, rect: RectangleInstance, room?: Room): ex.Entity | null {
    if (!this.data || rect.isVisible === false) return null;

    const indexedTile = rect.tileId ? this.tileIndex.get(rect.tileId) : undefined;
    const tags = indexedTile?.tile.tags ?? [];
    const isSolid = tags.some(t => this.solidTags.includes(t));

    const offsetX = this.coordinateMode === "room-relative" && room ? room.x : 0;
    const offsetY = this.coordinateMode === "room-relative" && room ? room.y : 0;

    const actor = new ex.Actor({
      name: rect.name || rect.id,
      x: offsetX + rect.x + rect.width / 2,
      y: offsetY + rect.y + rect.height / 2,
      width: rect.width,
      height: rect.height,
      collisionType: isSolid ? ex.CollisionType.Fixed : ex.CollisionType.PreventCollision,
    });

    const graphic = indexedTile ? this.buildTileGraphic(indexedTile, rect.width, rect.height) : undefined;

    if (graphic) {
      actor.graphics.use(graphic);
    }

    scene.add(actor);
    return actor;
  }
}
