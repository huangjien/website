"use client";
import { useMemo, useState } from "react";
import { BiChevronRight, BiFolder } from "react-icons/bi";
import { cn } from "../../lib/cn";

/**
 * Build a folder tree from flat file items ({path, ...}).
 * @param {Array<{path: string}>} items
 * @returns {{folders: Map<string, Object>, files: Array<Object>}} root node.
 */
export const buildTree = (items) => {
  const root = { folders: new Map(), files: [] };
  for (const item of items) {
    const segments = (item.path || "").split("/").filter(Boolean);
    if (segments.length === 0) {
      continue;
    }
    let node = root;
    for (const segment of segments.slice(0, -1)) {
      if (!node.folders.has(segment)) {
        node.folders.set(segment, { folders: new Map(), files: [] });
      }
      node = node.folders.get(segment);
    }
    node.files.push(item);
  }
  return root;
};

const fileName = (path) => path.split("/").filter(Boolean).pop() || path;

function TreeLevel({
  node,
  prefix,
  depth,
  expanded,
  onToggle,
  selectedPath,
  onSelect,
}) {
  const folders = [...node.folders.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  );
  // Newest first within each level; alphabetical path breaks ties
  // (items without updated_at sort last).
  const files = [...node.files].sort(
    (a, b) =>
      (b.updated_at ?? 0) - (a.updated_at ?? 0) || a.path.localeCompare(b.path),
  );

  return (
    <ul className='space-y-0.5'>
      {folders.map(([name, child]) => {
        const folderPath = `${prefix}${name}/`;
        const open = expanded.has(folderPath);
        return (
          <li key={folderPath}>
            <button
              type='button'
              data-testid='tree-folder'
              data-path={folderPath}
              aria-expanded={open}
              className='flex w-full items-center gap-1 rounded-md px-1.5 py-1 text-sm text-muted-foreground hover:bg-accent/40 hover:text-accent-foreground transition-colors cursor-pointer'
              style={{ paddingLeft: `${depth * 14 + 6}px` }}
              onClick={() => onToggle(folderPath)}
            >
              <BiChevronRight
                size='1em'
                aria-hidden='true'
                className={cn(
                  "shrink-0 transition-transform duration-fast",
                  open && "rotate-90",
                )}
              />
              <BiFolder size='1.1em' aria-hidden='true' className='shrink-0' />
              <span className='truncate'>{name}</span>
            </button>
            {open && (
              <TreeLevel
                node={child}
                prefix={folderPath}
                depth={depth + 1}
                expanded={expanded}
                onToggle={onToggle}
                selectedPath={selectedPath}
                onSelect={onSelect}
              />
            )}
          </li>
        );
      })}
      {files.map((file) => {
        const active = file.path === selectedPath;
        return (
          <li key={file.path}>
            <button
              type='button'
              data-testid='tree-file'
              data-path={file.path}
              aria-current={active ? "true" : undefined}
              className={cn(
                "flex w-full items-center rounded-md px-1.5 py-1 text-sm transition-colors cursor-pointer",
                active
                  ? "bg-primary/15 text-primary font-medium"
                  : "text-foreground hover:bg-accent/40 hover:text-accent-foreground",
              )}
              style={{ paddingLeft: `${depth * 14 + 22}px` }}
              onClick={() => onSelect(file.path)}
              title={file.path}
            >
              <span className='truncate'>{fileName(file.path)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Collapsible folder tree over flat file paths. Root folders start
 * expanded; clicking a file reports its full path.
 * @param {Object} props
 * @param {Array<{path: string, updated_at?: number}>} props.items - Flat file items.
 * @param {string|null} props.selectedPath - Currently selected file path.
 * @param {Function} props.onSelect - Called with the file path on click.
 * @returns {JSX.Element}
 */
export default function FileTree({ items, selectedPath, onSelect }) {
  const root = useMemo(() => buildTree(items), [items]);
  const [overrides, setOverrides] = useState(new Map());
  const expanded = new Set([...root.folders.keys()].map((name) => `${name}/`));
  for (const [path, open] of overrides) {
    if (open) expanded.add(path);
    else expanded.delete(path);
  }

  const toggle = (folderPath) =>
    setOverrides((previous) => {
      const defaultOpen = !folderPath.slice(0, -1).includes("/");
      return new Map(previous).set(
        folderPath,
        !(previous.get(folderPath) ?? defaultOpen),
      );
    });

  return (
    <div data-testid='file-tree' role='tree'>
      <TreeLevel
        node={root}
        prefix=''
        depth={0}
        expanded={expanded}
        onToggle={toggle}
        selectedPath={selectedPath}
        onSelect={onSelect}
      />
    </div>
  );
}
