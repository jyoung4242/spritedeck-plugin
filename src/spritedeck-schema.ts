import { z } from "zod";

export const RectTupleSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export type RectTuple = z.infer<typeof RectTupleSchema>;

export const SourceRectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

export const LayerSlotsSchema = z
  .object({
    solo: RectTupleSchema.optional(),
    tl: RectTupleSchema.optional(),
    t: RectTupleSchema.optional(),
    tr: RectTupleSchema.optional(),
    l: RectTupleSchema.optional(),
    c: RectTupleSchema.optional(),
    r: RectTupleSchema.optional(),
    bl: RectTupleSchema.optional(),
    b: RectTupleSchema.optional(),
    br: RectTupleSchema.optional(),
    h3l: RectTupleSchema.optional(),
    h3m: RectTupleSchema.optional(),
    h3r: RectTupleSchema.optional(),
    v3t: RectTupleSchema.optional(),
    v3m: RectTupleSchema.optional(),
    v3b: RectTupleSchema.optional(),
  })
  .passthrough();

export const TileFrameLayerSchema = z
  .object({
    slots: LayerSlotsSchema.default({}),
  })
  .passthrough();

export const TileFrameSchema = z
  .object({
    durationAfter: z.number().default(200),
    layers: z.array(TileFrameLayerSchema).default([]),
  })
  .passthrough();

export const TileDefinitionSchema = z
  .object({
    id: z.string(),
    name: z.string().default(""),
    description: z.string().default(""),
    belongsToFolderId: z.string().nullable().default(null),
    isRectanglePaintable: z.boolean().default(false),
    repeatType: z.string().default("Adaptive"),
    layerNumber: z.number().default(0),
    frames: z.array(TileFrameSchema).default([]),
    customProperties: z.record(z.string(), z.unknown()).default({}),
    tags: z.array(z.string()).default([]),
  })
  .passthrough();

export const TileSetSchema = z
  .object({
    id: z.string(),
    name: z.string().default(""),
    exportKey: z.string().default(""),
    imageSrc: z.string().default(""),
    imageAssetId: z.string().optional(),
    tiles: z.array(TileDefinitionSchema).default([]),
  })
  .passthrough();

export const ObjectVariantSchema = z
  .object({
    id: z.string(),
    name: z.string().default(""),
    exportKey: z.string().default(""),
    tileId: z.string().nullable().default(null),
    tileOriginX: z.number().default(0),
    tileOriginY: z.number().default(0),
    canResizeX: z.boolean().default(false),
    canResizeY: z.boolean().default(false),
  })
  .passthrough();

export const CustomPropertyConfigSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().optional(),
    propertyKey: z.string(),
    type: z.string().optional(),
    defaultValue: z.unknown().optional(),
  })
  .passthrough();

export const ObjectTypeSchema = z
  .object({
    id: z.string(),
    name: z.string().default(""),
    description: z.string().default(""),
    belongsToFolderId: z.string().nullable().default(null),
    exportKey: z.string().default(""),
    emptyTileBackgroundColor: z.string().optional(),
    imageSrc: z.string().default(""),
    frames: z.array(z.object({ x: z.number(), y: z.number() }).passthrough()).default([]),
    width: z.number().default(16),
    height: z.number().default(16),
    canResizeX: z.boolean().default(false),
    canResizeY: z.boolean().default(false),
    variants: z.array(ObjectVariantSchema).default([]),
    customPropertyConfigs: z.array(CustomPropertyConfigSchema).default([]),
  })
  .passthrough();

export const StampSchema = z
  .object({
    id: z.string(),
    tileSetId: z.string(),
    source: SourceRectSchema,
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  })
  .passthrough();

export const ObjectInstanceSchema = z
  .object({
    id: z.string(),
    type: z.literal("Object"),
    layerId: z.string().optional(),
    name: z.string().default(""),
    objectTypeId: z.string(),
    variantId: z.string().nullable().default(null),
    x: z.number(),
    y: z.number(),
    width: z.number().default(16),
    height: z.number().default(16),
    customProperties: z.record(z.string(), z.unknown()).default({}),
    isLocked: z.boolean().default(false),
    isVisible: z.boolean().default(true),
  })
  .passthrough();

export const RectangleInstanceSchema = z
  .object({
    id: z.string(),
    type: z.literal("Rectangle"),
    layerId: z.string().optional(),
    name: z.string().default(""),
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    tileId: z.string().nullable().default(null),
    background: z.string().optional(),
    customProperties: z.record(z.string(), z.unknown()).default({}),
    isLocked: z.boolean().default(false),
    isVisible: z.boolean().default(true),
    stamps: z.array(StampSchema).default([]),
  })
  .passthrough();

export const RoomChildSchema = z.discriminatedUnion("type", [
  ObjectInstanceSchema,
  RectangleInstanceSchema,
]);

export const RoomSchema = z
  .object({
    id: z.string(),
    type: z.literal("Room"),
    name: z.string().default(""),
    x: z.number().default(0),
    y: z.number().default(0),
    width: z.number().default(160),
    height: z.number().default(128),
    children: z.array(RoomChildSchema).default([]),
    stamps: z.array(StampSchema).default([]),
    isLocked: z.boolean().default(false),
  })
  .passthrough();

export const LayerSchema = z
  .object({
    id: z.string(),
    name: z.string().default(""),
    color: z.string().optional(),
    isVisible: z.boolean().default(true),
  })
  .passthrough();

export const DocumentSchema = z
  .object({
    id: z.string(),
    type: z.string().default("Document"),
    name: z.string().default(""),
    layers: z.array(LayerSchema).default([]),
    rooms: z.array(RoomSchema).default([]),
    rectangles: z.array(RectangleInstanceSchema).default([]),
    objects: z.array(ObjectInstanceSchema).default([]),
    stamps: z.array(StampSchema).default([]),
    children: z.array(z.union([RoomSchema, RoomChildSchema])).default([]),
  })
  .passthrough();

export const SpriteDeckExportSchema = z
  .object({
    schemaVersion: z.number().default(1),
    projectId: z.string().optional(),
    project: z
      .object({
        name: z.string().default("Untitled Project"),
        defaultGameWindowWidth: z.number().optional(),
        defaultGameWindowHeight: z.number().optional(),
        tileSets: z.record(z.string(), TileSetSchema).default({}),
        objectTypes: z.record(z.string(), ObjectTypeSchema).default({}),
        objectTypeFolders: z.record(z.string(), z.unknown()).default({}),
      })
      .passthrough(),
    documents: z.record(z.string(), DocumentSchema).default({}),
  })
  .passthrough();

export type SpriteDeckExport = z.infer<typeof SpriteDeckExportSchema>;
export type TileDefinition = z.infer<typeof TileDefinitionSchema>;
export type ObjectType = z.infer<typeof ObjectTypeSchema>;
export type ObjectVariant = z.infer<typeof ObjectVariantSchema>;
export type ObjectInstance = z.infer<typeof ObjectInstanceSchema>;
export type RectangleInstance = z.infer<typeof RectangleInstanceSchema>;
export type Room = z.infer<typeof RoomSchema>;
