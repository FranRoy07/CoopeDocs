import { z } from 'zod';

export type SettingRule =
  | { type: 'boolean'; default?: boolean }
  | { type: 'integer'; min: number; max: number; default?: number }
  | { type: 'enum'; values: string[]; default?: string }
  | { type: 'string'; maxLength?: number; default?: string };

export interface ComponentSpec {
  key: string;
  name: string;
  scope: 'item' | 'collection';
  required: boolean;
  defaultEnabled: boolean;
  fields: string[];
  settingsSchema: Record<string, SettingRule>;
}

export interface DesignItem {
  type: string;
  enabled: boolean;
  order: number;
  settings: Record<string, unknown>;
}

export interface DesignConfig {
  schemaVersion: number;
  components: DesignItem[];
}

export interface TemplateSpec {
  key: string;
  name: string;
  description?: string;
  icon?: string;
  category?: string;
  version: number;
  themes: string[];
  layouts: string[];
  components: string[];
  defaultTheme: string;
  defaultLayout: string;
  componentSpecs: ComponentSpec[];
  defaultDesign: DesignConfig;
}

export interface CollectionDesign {
  id: string;
  name: string;
  template_key: string;
  theme_key: string;
  layout_key: string;
  config: DesignConfig | Record<string, never>;
  config_revision: number;
}

export function isDesignConfig(value: unknown): value is DesignConfig {
  if (typeof value !== 'object' || value === null) return false;
  const config = value as { schemaVersion?: unknown; components?: unknown };
  return config.schemaVersion === 1 && Array.isArray(config.components);
}

export function effectiveConfig(
  collection: CollectionDesign,
  template: TemplateSpec,
): DesignConfig {
  return isDesignConfig(collection.config)
    ? collection.config
    : structuredClone(template.defaultDesign);
}

export function defaultSettings(spec: ComponentSpec): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(spec.settingsSchema)
      .filter(([, rule]) => 'default' in rule && rule.default !== undefined)
      .map(([key, rule]) => [key, rule.default]),
  );
}

export function moveDesignItem(items: DesignItem[], index: number, delta: number): DesignItem[] {
  const nextIndex = index + delta;
  if (index < 0 || nextIndex < 0 || nextIndex >= items.length) return items;
  const reordered = [...items];
  const moved = reordered.splice(index, 1)[0];
  if (!moved) return items;
  reordered.splice(nextIndex, 0, moved);
  return reordered.map((item, position) => ({ ...item, order: position + 1 }));
}

export function parseSettingInput(rule: SettingRule, raw: string): unknown {
  if (rule.type === 'boolean') return raw === 'true';
  if (rule.type === 'integer') {
    const value = Number(raw);
    return Number.isInteger(value) ? value : Number.NaN;
  }
  return raw;
}

function ruleSchema(rule: SettingRule): z.ZodTypeAny {
  if (rule.type === 'boolean') return z.boolean();
  if (rule.type === 'integer') return z.number().int().min(rule.min).max(rule.max);
  if (rule.type === 'enum') return z.enum(rule.values as [string, ...string[]]);
  return z.string().max(rule.maxLength ?? 80);
}

export function designConfigSchema(template: TemplateSpec) {
  const specs = new Map(template.componentSpecs.map((spec) => [spec.key, spec]));
  const allowed = template.componentSpecs.map((spec) => spec.key) as [string, ...string[]];
  const required = template.componentSpecs.filter((spec) => spec.required).map((spec) => spec.key);

  return z
    .object({
      schemaVersion: z.literal(1),
      components: z
        .array(
          z
            .object({
              type: z.enum(allowed),
              enabled: z.boolean(),
              order: z.number().int().min(1).max(1000),
              settings: z.record(z.string(), z.unknown()),
            })
            .superRefine((item, context) => {
              const spec = specs.get(item.type);
              if (!spec) return;
              const schema = z
                .object(Object.fromEntries(
                  Object.entries(spec.settingsSchema).map(([key, rule]) => [key, ruleSchema(rule)]),
                ))
                .strict();
              const result = schema.safeParse(item.settings);
              if (!result.success) {
                context.addIssue({
                  code: 'custom',
                  message: `Ajustes inválidos para ${spec.name}.`,
                });
              }
              if (spec.required && !item.enabled) {
                context.addIssue({
                  code: 'custom',
                  message: `${spec.name} es obligatorio.`,
                });
              }
            }),
        )
        .min(1),
    })
    .superRefine((config, context) => {
      const types = config.components.map((item) => item.type);
      const orders = config.components.map((item) => item.order);
      if (new Set(types).size !== types.length) {
        context.addIssue({ code: 'custom', message: 'No se permiten componentes duplicados.' });
      }
      if (new Set(orders).size !== orders.length) {
        context.addIssue({ code: 'custom', message: 'No se permiten órdenes duplicados.' });
      }
      for (const key of required) {
        if (!types.includes(key)) {
          context.addIssue({ code: 'custom', message: `Falta el componente obligatorio ${key}.` });
        }
      }
    });
}
