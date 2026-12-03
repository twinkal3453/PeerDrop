import { Link } from 'react-router-dom';
import { Globe2, Heart, Link2, LockKeyhole, ShieldCheck, Wifi } from 'lucide-react';
import { COPY } from '../config/constants';
export default function About() {
  return (
    <div className="page about-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A SMALL APP WITH A SIMPLE IDEA</span>
          <h1>
            Sharing should feel closer<span className="purple">.</span>
          </h1>
          <p>Less in the middle. More between you.</p>
        </div>
      </div>
      <section className="about-hero panel">
        <img src="./icon.svg" width="76" height="76" alt="PeerDrop" />
        <h2>Meet PeerDrop.</h2>
        <p>
          A quiet little place for your files to find their way.
          <br />A frontend-only, open-browser experience built around a direct connection.
        </p>
        <Link to="/send" className="button button-primary">
          Share your first file
        </Link>
      </section>
      <div className="about-grid">
        <section className="panel about-card">
          <LockKeyhole size={27} />
          <h3>Private by design.</h3>
          <p>
            WebRTC’s DTLS encrypts your files in transit. File contents are never uploaded to our
            servers, and there are no analytics, trackers, accounts, or remote databases.
          </p>
        </section>
        <section className="panel about-card">
          <Link2 size={27} />
          <h3>A real introduction.</h3>
          <p>
            You exchange a complete SDP offer and answer by QR, text or file. No discovery server,
            short-code lookup, or signaling service. Compare fingerprints over a trusted channel to
            verify identity.
          </p>
        </section>
        <section className="panel about-card">
          <Wifi size={27} />
          <h3>A little closer to home.</h3>
          <p>{COPY.localHelp} Strict local mode uses no STUN or TURN servers.</p>
        </section>
        <section className="panel about-card">
          <Globe2 size={27} />
          <h3>A little further, your way.</h3>
          <p>
            Internet mode includes Google STUN by default. You can configure your own STUN or TURN
            servers in Settings. TURN can relay encrypted traffic when a direct connection is
            blocked. Connection statistics show direct or relayed when available.
          </p>
        </section>
      </div>
      <section className="panel about-details">
        <h2>A few things to keep in mind.</h2>
        <p>
          {COPY.offlineHelp} Transfers can stop if either browser closes, suspends or loses the
          network.
        </p>
        <p>
          Install or fully cache PeerDrop online once to open the app shell offline. Installation is
          offered when your browser supports it; on iOS, use Share → Add to Home Screen.
        </p>
        <p>
          Use a current Chrome, Edge, Firefox or Safari browser. Camera, service workers and
          clipboard need HTTPS or localhost. Direct-to-disk saving is available only in supported
          browsers; other browsers use a bounded Blob fallback. No unlimited file size claims.
        </p>
        <p>
          Each received file needs explicit approval. Downloaded files remain untrusted: PeerDrop
          never executes files or renders incoming HTML. History stores metadata on this device, and
          settings let you erase it.
        </p>
        <p>
          QR generation uses{' '}
          <a
            href="https://www.npmjs.com/package/code-generator-library"
            target="_blank"
            rel="noreferrer"
          >
            code-generator-library
          </a>
          . All application assets and fonts are bundled locally.
        </p>
        <Link className="text-button" to="/settings">
          <ShieldCheck size={16} />
          Your privacy and browser settings
        </Link>
      </section>
      <p className="about-signoff">
        <Heart size={15} />
        Made for the small moments between devices. <span>PeerDrop v1.0.0</span>
      </p>
    </div>
  );
}
