"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, ExternalLink, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import artworks from "./artworks.json";
import styles from "./gallery.module.css";

export default function ArtGallery() {
  const [selected, setSelected] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const artwork = selected === null ? null : artworks[selected];

  useEffect(() => {
    const modal = dialog.current;
    if (!modal || selected === null) return;
    if (!modal.open) modal.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [selected]);

  function close() {
    dialog.current?.close();
    setSelected(null);
  }

  function move(direction: number) {
    setSelected(index => index === null ? null : (index + direction + artworks.length) % artworks.length);
  }

  return (
    <>
      <div className={styles.grid}>
        {artworks.map((item, index) => (
          <figure className={styles.work} key={item.id}>
            <button className={styles.thumbnail} type="button" aria-label={`View ${item.title}`} onClick={() => setSelected(index)}>
              <Image src={item.src} alt={`${item.title}, artwork by Gary Thomas Whitehead`} fill sizes="(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 400px" priority={index < 3} />
              <span className={styles.expand} aria-hidden="true"><Maximize2 size={18} /></span>
            </button>
            <figcaption>{item.title}</figcaption>
          </figure>
        ))}
      </div>
      <dialog className={styles.dialog} ref={dialog} aria-labelledby="artwork-title" onClose={() => setSelected(null)} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }} onKeyDown={event => {
        if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
        if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
      }}>
        {artwork && (
          <div className={styles.viewer}>
            <div className={styles.viewerHeader}>
              <h2 id="artwork-title">{artwork.title}</h2>
              <button className={styles.iconButton} type="button" aria-label="Close artwork" title="Close artwork" onClick={close}><X size={24} /></button>
            </div>
            <div className={styles.largeImage}>
              <Image key={artwork.id} src={artwork.src} alt={`${artwork.title}, artwork by Gary Thomas Whitehead`} fill sizes="(max-width: 700px) 95vw, 1200px" loading="eager" />
            </div>
            <div className={styles.viewerFooter}>
              <div className={styles.viewerNavigation}>
                <button className={styles.iconButton} type="button" aria-label="Previous artwork" title="Previous artwork" onClick={() => move(-1)}><ChevronLeft size={24} /></button>
                <span aria-live="polite">{selected! + 1} / {artworks.length}</span>
                <button className={styles.iconButton} type="button" aria-label="Next artwork" title="Next artwork" onClick={() => move(1)}><ChevronRight size={24} /></button>
              </div>
              <a className={styles.originalLink} href={artwork.src} target="_blank" rel="noopener noreferrer">View original<ExternalLink size={16} aria-hidden="true" /></a>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
