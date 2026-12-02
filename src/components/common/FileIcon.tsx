import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileText,
  FileVideo,
} from 'lucide-react';
export function FileIcon({ name, mime = '' }: { name: string; mime?: string }) {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const Icon =
    mime.startsWith('image/') || /^(png|jpe?g|gif|webp|heic|svg)$/.test(ext)
      ? FileImage
      : mime.startsWith('video/') || /^(mp4|mov|webm)$/.test(ext)
        ? FileVideo
        : mime.startsWith('audio/')
          ? FileAudio
          : /^(zip|rar|7z|tar|gz)$/.test(ext)
            ? FileArchive
            : /^(pdf|docx?|txt|md)$/.test(ext)
              ? FileText
              : /^(js|ts|json|html|css|py)$/.test(ext)
                ? FileCode
                : File;
  return (
    <span
      className={`file-icon ${Icon === FileImage ? 'file-peach' : Icon === FileText ? 'file-blue' : 'file-purple'}`}
    >
      <Icon size={22} />
    </span>
  );
}
