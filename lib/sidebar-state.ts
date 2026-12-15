// The cookie that keeps the sidebar closed or open from page to page. The
// layout reads it so the first paint is already right (app/(app)/layout.tsx);
// SidebarToggle writes it.
export const sidebarCookie = "sidebar"

export type SidebarState = "open" | "closed"
