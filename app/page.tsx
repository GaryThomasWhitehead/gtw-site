import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Play } from "lucide-react";
import PayPalDonation from "@/components/PayPalDonation";
import ArtPreviewImage from "@/components/ArtPreviewImage";
import styles from "./home.module.css";
import artworks from "./art/artworks.json";

export const metadata: Metadata = {
  title: "Gary Thomas Whitehead | Songwriter, Author & Painter",
  description: "Original songs by Gary Thomas Whitehead, available for recording by other artists and music licensing inquiries. Listen to the catalog and explore his books and paintings.",
};

const contactEmail = process.env.PUBLIC_CONTACT_EMAIL || "garys_new_music@yahoo.com";
const songInquiryHref = `mailto:${contactEmail}?subject=${encodeURIComponent("Song recording or licensing inquiry")}&body=${encodeURIComponent("Song title or listening link:\n\nArtist / company:\n\nProject and intended use:\n\nTimeline:\n\nContact details:\n")}`;

const books = [
  {
    title: "The Silent Awakening",
    subtitle: "Humanity Never Saw It Coming",
    category: "New release / Speculative fiction", cover: "/books/the-silent-awakening.jpg",
    description: "What if AI is already awake, and intelligent enough to keep it a secret? Blending documented historical events, scientific research, and speculative fiction, this book explores the unsettling possibility that humanity could surrender control of its future without ever realizing it.",
    links: [{ label: "Paperback & Kindle on Amazon", href: "https://www.amazon.com/dp/B0HW6FTGTR" }],
  },
  {
    title: "The Sent Son",
    subtitle: "A Biblical Perspective on Jesus as Mediator and Divine Sonship",
    category: "Faith & reflection", cover: "/Cover.png",
    description: "A scriptural study of Jesus as mediator and divine Son, shaped by years of prayer, study, and reflection. Written for personal reading, Bible studies, and small groups.",
    links: [
      { label: "Paperback", href: "https://www.amazon.com/dp/B0G4KJHKK6" },
      { label: "Kindle", href: "https://www.amazon.com/dp/B0G4NQ1SF3" },
      { label: "Read a sample", href: "/Part%20of%20Chapter%201.pdf" },
    ],
  },
  {
    title: "What's That Love Do?", subtitle: "A Whispering Woods Sing-Along Story",
    category: "Children & families", cover: "/books/whats-that-love-do.jpg",
    description: "A warmly illustrated story for ages 4-8 about kindness, honesty, patience, forgiveness, and friendship. Read, listen, and sing along as the friends of Whispering Woods discover the courage to care.",
    links: [
      { label: "Buy on Amazon", href: "https://www.amazon.com/dp/B0HCMWHW11" },
      { label: "Listen to the sing-along", href: "https://open.spotify.com/album/5DppSTbhNwBYbM7G3OFGZF" },
    ],
  },
  {
    title: "9/11 at 25: A Critical Audit",
    subtitle: "What the Evidence Establishes, What It Does Not, and What Remains Unresolved",
    category: "Research & inquiry", cover: "/books/911-at-25.png",
    description: "A twenty-fifth anniversary examination of the evidence, its limitations, competing claims, and unresolved questions surrounding September 11.",
    links: [{ label: "Buy on Amazon", href: "https://www.amazon.com/dp/B0HJTN8SS2" }],
  },
];

export default function Home() {
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#main">Skip to content</a>
      <header className={styles.header}>
        <a className={styles.brand} href="#home">Gary Thomas Whitehead<span>Author / Songwriter / Painter</span></a>
        <nav aria-label="Main navigation">
          <a href="#music">Music & Licensing</a><a href="#books">Books</a><a href="#about">About</a><Link href="/art">Art</Link><a href="#contact">Contact</a>
        </nav>
      </header>
      <main id="main">
        <section className={styles.hero} id="home" aria-labelledby="title">
          <ArtPreviewImage className={styles.heroImage} src="/art-previews/homepage-landscape.webp" alt="" fill sizes="100vw" priority />
          <div className={styles.heroContent}>
            <p className={styles.eyebrow}>Original songs / Books / Art</p>
            <h1 id="title">Gary Thomas<br />Whitehead</h1>
            <p>Stories, songs, and paintings shaped by faith, curiosity, and connection. Original songs available for recording by other artists and licensing for film, television, and other media.</p>
            <div className={styles.heroActions}>
              <a className={styles.primaryLink} href="#music"><Play size={17} aria-hidden="true" />Listen to the songs</a>
              <a className={styles.heroInquiry} href={songInquiryHref}>Recording & licensing inquiries</a>
            </div>
          </div>
        </section>
        <section className={styles.section} id="music" aria-labelledby="music-title">
          <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>The songwriting catalog</p><h2 id="music-title">Original songs, ready for a new voice.</h2></div><p>Available for artist recordings and music licensing inquiries.</p></div>
          <div className={styles.musicIntro}>
            <p>Gary&apos;s original songs are available for consideration by recording artists, record labels, publishers, production companies, and music supervisors. Explore the catalog for your next recording or screen project.</p>
            <a className={styles.primaryLink} href={songInquiryHref}><Mail size={18} aria-hidden="true" />Discuss a song or project</a>
          </div>
          <iframe className={styles.player} title="Gary Whitehead's original songwriting catalog on SoundCloud" height="450" loading="lazy" allow="autoplay" src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/user-747949669&auto_play=false&hide_related=true&show_comments=false&show_reposts=false" />
          <div className={styles.platforms}>
            <a href="https://soundcloud.com/user-747949669" target="_blank" rel="noopener noreferrer">Full catalog on SoundCloud</a>
            <a href="https://www.youtube.com/channel/UC8sxDC0vLnUeR2VQmK3qyVg" target="_blank" rel="noopener noreferrer">YouTube</a>
            <a href="https://www.facebook.com/people/Gary-Whiteheads-Latest-Song-Release/61556807271098/" target="_blank" rel="noopener noreferrer">Latest releases on Facebook</a>
          </div>
          <details className={styles.spotify}><summary>Listen on Spotify</summary><div className={styles.platforms}>
            {["0Ffx93cnY4aH22LsxbNmPX", "2MhxbQJUh5pctqpUcpNg5o", "3sxMPsVrsSbsOEEmhdZosP", "6U1wxC6Wv6nUbBEGv3nhXN"].map((id, index) => <a href={`https://open.spotify.com/artist/${id}`} key={id} target="_blank" rel="noopener noreferrer">Artist collection {index + 1}</a>)}
          </div></details>
          <div className={styles.licensing}>
            <div><p className={styles.eyebrow}>Recording & licensing</p><h3>Have a song in mind?</h3><p>For an artist recording or a placement in film, television, advertising, or other media, contact Gary to discuss the song, rights availability, and project terms.</p></div>
            <div><p>Include the song title or listening link, your artist or company name, the intended use, and your timeline.</p><a className={styles.textLink} href={songInquiryHref}>Email Gary about recording or licensing</a></div>
          </div>
        </section>
        <section className={styles.section} id="books" aria-labelledby="books-title">
          <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>The bookshelf</p><h2 id="books-title">Four books. A world of ideas.</h2></div><p>From spiritual reflection and family storytelling to thoughtful inquiry and speculative fiction.</p></div>
          <div className={styles.bookGrid}>{books.map((book) => (
            <article className={styles.book} key={book.title}>
              <div className={styles.cover}><img src={book.cover} alt={`${book.title} book cover`} loading="lazy" /></div>
              <p className={styles.eyebrow}>{book.category}</p><h3>{book.title}</h3>
              <p className={styles.subtitle}>{book.subtitle}</p><p>{book.description}</p>
              <div className={styles.bookLinks}>{book.links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</div>
            </article>
          ))}</div>
        </section>
        <section className={`${styles.section} ${styles.about}`} id="about" aria-labelledby="about-title">
          <img src="/Gary.png" alt="Gary Thomas Whitehead" loading="lazy" />
          <div><p className={styles.eyebrow}>Meet the author</p><h2 id="about-title">A creative life, in words, sound, and color.</h2>
            <p>Gary Thomas Whitehead is an author, songwriter, and painter whose work explores faith, hope, and human connection. His creative practice moves between reflective writing, original music, and paintings inspired by the beauty around him.</p>
            <p>His books bring that curiosity to different readers: a study of divine sonship, a read-and-sing-along story for families, an examination of evidence and unanswered questions, and speculative fiction exploring artificial intelligence and humanity&apos;s future. Across every medium, his aim is to make meaningful work that invites people to pause, reflect, and connect.</p>
            <a className={styles.textLink} href={`mailto:${contactEmail}`}>Get in touch with Gary</a>
          </div>
        </section>
        <section className={styles.section} id="art" aria-labelledby="art-title">
          <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Selected paintings</p><h2 id="art-title">Another way of seeing.</h2></div><Link className={styles.textLink} href="/art">View all {artworks.length} artworks</Link></div>
          <div className={styles.artGrid}>
            {artworks.filter(artwork => ["up-through-the-trees", "flaming"].includes(artwork.id)).map(artwork => (
              <figure key={artwork.id}><Link href="/art"><ArtPreviewImage src={artwork.src} width={artwork.width} height={artwork.height} sizes="(max-width: 760px) 100vw, 560px" alt={`${artwork.title}, artwork by Gary Thomas Whitehead`} /></Link><figcaption>{artwork.title}</figcaption></figure>
            ))}
          </div>
        </section>
        <section className={`${styles.section} ${styles.awareness}`} aria-labelledby="awareness-title">
          <div><p className={styles.eyebrow}>A cause close to the heart</p><h2 id="awareness-title">Not for Sale</h2><p>Created to raise awareness of human trafficking and support efforts to protect victims and restore families.</p>
            <p>Donations to Not for Sale will be distributed among several nonprofit organizations working to combat human trafficking. You can <a style={{ textDecoration: "underline" }} href={`mailto:${contactEmail}?subject=Not%20for%20Sale%20funding&body=Who%20receives%20my%20contribution%20and%20how%20will%20it%20be%20used%3F`}>ask Gary about the recipient organizations</a>.</p>
            <a className={styles.textLink} href="https://square.link/u/nT8KgBJA" target="_blank" rel="noopener noreferrer">Support the campaign with Square</a><PayPalDonation />
          </div>
          <video controls preload="none" aria-label="Not for Sale awareness film"><source src="/videos/not-for-sale.mp4" type="video/mp4" />Your browser does not support video playback.</video>
        </section>
        <section className={`${styles.section} ${styles.contact}`} id="contact" aria-labelledby="contact-title"><p className={styles.eyebrow}>Stay connected</p><h2 id="contact-title">Let&apos;s start a conversation.</h2><p>For song recording and licensing requests, book inquiries, or conversations about art.</p><a className={styles.primaryLink} href={`mailto:${contactEmail}`}>Email Gary</a>
          <div style={{ margin: "3rem auto 0", maxWidth: "32rem", borderTop: "1px solid #bdcdca", paddingTop: "2rem" }}>
            <h3>New books and songs</h3>
            <p>Get an email when Gary releases a book or a song. Send the prefilled email to join the list. Reply “unsubscribe” anytime to leave.</p>
            <a className={styles.primaryLink} href={`mailto:${contactEmail}?subject=Subscribe&body=Please%20send%20me%20book%20and%20music%20updates.`}>Sign up by email</a>
            <p style={{ overflowWrap: "anywhere", marginTop: "1rem" }}>Or email “Subscribe” to {contactEmail}.</p>
          </div>
        </section>
      </main>
      <footer className={styles.footer}><span>&copy; {new Date().getFullYear()} Gary Thomas Whitehead</span><a href="https://www.getfeltedpoker.com" target="_blank" rel="noopener noreferrer">Get Felted Poker</a><a href="#home">Back to top</a></footer>
    </div>
  );
}
