"use client";

import { useEffect, useState } from "react";

export function ArchitectureViewer({ initialTheme }: { initialTheme: "dark" | "light" }) {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    const root = document.documentElement;
    const syncTheme = () => setTheme(root.dataset.theme === "light" ? "light" : "dark");
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    syncTheme();
    return () => observer.disconnect();
  }, []);

  return <iframe className="architecture-viewer" title="Interactive NODE0 system architecture"
    src={`/architecture/node0.html?embed=1&theme=${theme}`}
    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />;
}
