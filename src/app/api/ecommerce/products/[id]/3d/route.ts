import { requireModuleAccess } from "@/shared/lib/auth/permissions";
import { threeDRoutes } from "@/modules/ecommerce/lib/threeDRoutes";

// GET / PATCH / POST /api/ecommerce/products/[id]/3d — see threeDRoutes.ts.
export const { GET, PATCH, POST } = threeDRoutes(() => requireModuleAccess("e-commerce"));
