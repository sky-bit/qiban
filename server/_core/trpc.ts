import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

type SupportedRole = "user" | "admin" | "client" | "super_admin" | "agency_operator";

function requireRole(roles: SupportedRole[]) {
  return t.procedure.use(
    t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || !roles.includes(ctx.user.role as SupportedRole)) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

      return next({
        ctx: {
          ...ctx,
          user: ctx.user,
        },
      });
    }),
  );
}

export const clientProcedure = requireRole(["client", "user"]);
export const backofficeProcedure = requireRole(["super_admin", "agency_operator", "admin"]);
export const superAdminProcedure = requireRole(["super_admin"]);
export const agencyProcedure = requireRole(["agency_operator"]);

/** Temporary compatibility alias. New routes must choose superAdminProcedure or agencyProcedure explicitly. */
export const adminProcedure = backofficeProcedure;
