import { z } from "zod";
export declare const rowFields: {
    upc: z.ZodOptional<z.ZodString>;
    mpn: z.ZodOptional<z.ZodString>;
    sku: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    cost: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
    quantity: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
};
export declare const rowSchema: z.ZodObject<{
    upc: z.ZodOptional<z.ZodString>;
    mpn: z.ZodOptional<z.ZodString>;
    sku: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    cost: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
    quantity: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
}, z.core.$strict>;
export type InventoryRow = z.infer<typeof rowSchema>;
export declare const feedFields: {
    rows: z.ZodArray<z.ZodObject<{
        upc: z.ZodOptional<z.ZodString>;
        mpn: z.ZodOptional<z.ZodString>;
        sku: z.ZodOptional<z.ZodString>;
        title: z.ZodOptional<z.ZodString>;
        cost: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
        quantity: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
    }, z.core.$strict>>;
};
