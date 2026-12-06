"use client";
import { useState } from "react";
import FileTree from "./FileTree";
import FilePreview from "./FilePreview";

/**
 * Split file browser: folder tree on the left, selected file's content
 * preview on the right. Stacks vertically on small screens.
 * @param {Object} props
 * @param {Array<{path: string, media_type?: string, size?: number}>} props.items
 * @param {string|null} [props.project] - Project id (null = assets namespace).
 * @returns {JSX.Element}
 */
export default function FileBrowser({ items, project = null }) {
  const [selected, setSelected] = useState(null);
  const selectedFile = selected
    ? items.find((item) => item.path === selected) || null
    : null;

  return (
    <div className='flex flex-col lg:flex-row gap-4 m-2'>
      <div
        data-testid='file-tree-panel'
        className='lg:w-80 shrink-0 rounded-xl glass p-3 shadow-sm overflow-y-auto max-h-[45vh] lg:max-h-[75vh]'
      >
        <FileTree
          items={items}
          selectedPath={selected}
          onSelect={setSelected}
        />
      </div>
      <div
        data-testid='file-preview-panel'
        className='flex-1 min-w-0 rounded-xl glass p-4 shadow-sm'
      >
        <FilePreview file={selectedFile} project={project} />
      </div>
    </div>
  );
}
