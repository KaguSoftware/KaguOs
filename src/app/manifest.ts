import type { MetadataRoute } from "next";

/**
 * Makes KaguOs installable ("Add to Home Screen" / Chrome's install prompt).
 *
 * English only, unlike the tab title: browsers fetch the manifest without
 * cookies, so the `kagu-locale` cookie the root layout reads never arrives
 * here. The app name is a brand, so this costs Arabic readers nothing.
 *
 * `background_color` is pure black to match the icon artwork's own field, so
 * the Android splash screen (icon centred on this colour) has no visible seam.
 * `theme_color` is `--bg` from globals.css converted to sRGB hex; manifests
 * don't accept oklch.
 *
 * The proxy matcher excludes `/manifest.webmanifest`. Without that, a
 * signed-out fetch would be redirected to /login and the browser would try to
 * parse the login HTML as a manifest.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "KaguOs",
    short_name: "KaguOs",
    description: "Kagu's studio operating system.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#000000",
    theme_color: "#020403",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
