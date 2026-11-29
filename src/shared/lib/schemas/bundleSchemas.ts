import { z } from "zod";

export const bundleLineSchema = z
    .object({
        productId: z.number().int().positive("Select a component item"),
        qty: z.number().positive("Quantity must be greater than 0").max(100000),
        isMandatory: z.boolean().default(true),
        minQty: z.number().min(0).max(100000).default(1),
        sortOrder: z.number().int().min(0).default(0),
    })
    .superRefine((val, ctx) => {
        if (val.isMandatory) {
            if (val.minQty <= 0) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["minQty"],
                    message: "Mandatory item minimum qty must be greater than 0",
                });
            }
            if (val.minQty > val.qty) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["minQty"],
                    message: "Minimum qty cannot exceed component qty",
                });
            }
        }
    })
    .transform((val) => ({
        ...val,
        minQty: val.isMandatory ? val.minQty : 0,
    }));

const bundleDiscountRefine = (
    val: { discountType?: "FIXED" | "PERCENT"; discountValue?: number },
    ctx: z.RefinementCtx,
) => {
    if (val.discountType === "PERCENT" && (val.discountValue ?? 0) > 100) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["discountValue"],
            message: "Percentage discount cannot exceed 100%",
        });
    }
};

export const bundleCreateSchema = z
    .object({
        productId: z.number().int().positive("Select or create the virtual bundle product"),
        discountType: z.enum(["FIXED", "PERCENT"]).default("FIXED"),
        discountValue: z.number().min(0).max(10000000).default(0),
        minKeepPercent: z.number().min(0).max(100).default(80),
        isActive: z.boolean().default(true),
        notes: z.string().trim().max(500).default(""),
        lines: z
            .array(bundleLineSchema)
            .min(1, "Add at least 1 component product to the bundle"),
    })
    .superRefine(bundleDiscountRefine);

export const bundleUpdateSchema = z
    .object({
        productId: z.number().int().positive().optional(),
        discountType: z.enum(["FIXED", "PERCENT"]).optional(),
        discountValue: z.number().min(0).max(10000000).optional(),
        minKeepPercent: z.number().min(0).max(100).optional(),
        isActive: z.boolean().optional(),
        notes: z.string().trim().max(500).optional(),
        lines: z
            .array(bundleLineSchema)
            .min(1, "Bundle must contain at least 1 component product")
            .optional(),
    })
    .superRefine(bundleDiscountRefine);
