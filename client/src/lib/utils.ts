import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import type { User } from "@supabase/supabase-js"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Role for UI routing. app_metadata is server-set (users.role mirror); user_metadata is the user-editable legacy copy. */
export function userRole(user?: Pick<User, "app_metadata" | "user_metadata"> | null): string | undefined {
  return user?.app_metadata?.role ?? user?.user_metadata?.role;
}
