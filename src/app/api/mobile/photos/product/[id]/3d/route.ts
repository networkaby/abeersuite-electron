import { requirePermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { threeDRoutes } from "@/modules/ecommerce/lib/threeDRoutes";

// GET / PATCH / POST /api/mobile/photos/product/[id]/3d — see threeDRoutes.ts.
export const { GET, PATCH, POST } = threeDRoutes(() => requirePermission(PERMISSIONS.MOBILE_PHOTOS_EDIT));
