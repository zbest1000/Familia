import { type CustomDecorator, SetMetadata } from "@nestjs/common";

export const ALLOW_UNFINISHED = "allowUnfinished";

/**
 * For a route or a controller behind AuthGuard that also answers someone whose account is
 * not finished, who has not agreed or has withdrawn, or who is restricted. It must not read
 * or save health or family data. Tested over all routes in account-state.test.ts.
 */
export const AllowUnfinished = (): CustomDecorator => SetMetadata(ALLOW_UNFINISHED, true);
