import type { Metadata } from "next";
import Link from "next/link";
import ArtGallery from "./ArtGallery";
import artworks from "./artworks.json";
import home from "../home.module.css";
import styles from "./gallery.module.css";

export const metadata: Metadata = {
  title: "Gary Created Art | Gary Thomas Whitehead",
  description: "Explore the complete gallery of paintings by Gary Thomas Whitehead, from mountain landscapes and quiet lakes to expressive abstract works.",
};

export default function ArtPage() {
  return (
    <div className={`${home.page} ${styles.page}`}>
      <a className={home.skipLink} href="#gallery-main">Skip to content</a>
      <header className={home.header}>
        <Link className={home.brand} href="/">Gary Thomas Whitehead<span>Author / Songwriter / Painter</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/#music">Music & Licensing</Link><Link href="/#books">Books</Link><Link href="/#about">About</Link><Link href="/art" aria-current="page">Art</Link><Link href="/#contact">Contact</Link>
        </nav>
      </header>
      <main className={styles.main} id="gallery-main">
        <section className={styles.intro} aria-labelledby="gallery-title">
          <div><p className={home.eyebrow}>Paintings by Gary Thomas Whitehead</p><h1 id="gallery-title">Gary Created Art</h1><p>Landscapes, quiet moments, and a little imagination.</p></div>
          <span className={styles.count}>{artworks.length} artworks</span>
        </section>
        <ArtGallery />
        <p className={styles.copyright}>&copy; Gary Thomas Whitehead. All rights reserved.</p>
      </main>
      <footer className={home.footer}><span>&copy; {new Date().getFullYear()} Gary Thomas Whitehead</span><Link href="/">Back to home</Link><a href="https://www.getfeltedpoker.com" target="_blank" rel="noopener noreferrer">Get Felted Poker</a></footer>
    </div>
  );
}
