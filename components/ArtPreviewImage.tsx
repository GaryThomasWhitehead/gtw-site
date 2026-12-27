"use client";

import Image, { type ImageProps } from "next/image";
import styles from "./ArtPreviewImage.module.css";

export default function ArtPreviewImage({ alt, className, ...props }: ImageProps) {
  // These are UI deterrents; the image file itself must already contain the watermark.
  return <Image {...props} alt={alt} className={`${styles.protectedImage} ${className || ""}`} draggable={false} onContextMenu={event => event.preventDefault()} onDragStart={event => event.preventDefault()} onCopy={event => event.preventDefault()} />;
}
