"use client";

import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Home" },
  { href: "/hours", label: "Hours" },
  { href: "/chanting", label: "Chanting" },
];

export function TopNav() {
  const pathname = usePathname();

  return (
    <nav className="top-nav" aria-label="Main navigation">
      {links.map((link) => {
        const active =
          link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <a key={link.href} href={link.href} aria-current={active ? "page" : undefined}>
            {link.label}
          </a>
        );
      })}
    </nav>
  );
}
