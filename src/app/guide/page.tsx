import { Title } from "@/ui/Title";
import { pageMetadata } from "../product";
import { Looks } from "./Looks";
import { Spot } from "./Spot";
import "../article.css";
import "./guide.css";

export const metadata = pageMetadata("/guide/", "How it works", "How to take a second photo from the same spot, line it up with the first one, check it and save the result.");

const saves = [
  ["Comparison page", "One HTML file with both photos and a line to pull between them. For a website, or to send to somebody."],
  ["Video", "A time-lapse through all photos, or a wipe or fade between two. From 1 to 60 seconds, with 720 to 2160 pixels on the short side."],
  ["Picture", "Before and after side by side, above each other or cut by a line, as JPEG or PNG."],
  ["Contact sheet", "The whole roll as strips of film on one picture, with your words and dates."],
  ["Aligned photos", "Every photo on its own, cut to the same frame, in one ZIP file. For a video program or a printed book."],
] as const;

export default function Page() {
  return (
    <article className="article guide">
      <Title>How it works</Title>
      <p className="lead">Two photos of one place never quite match. The camera was turned a little, stood closer, was held lower. GhostFrame moves, turns and scales the second photo until both show the same view.</p>
      <section className="guide-first" aria-labelledby="second-title">
        <div>
          <h2 id="second-title">Take the second photo</h2>
          <p>Stand where you stood the first time. Look for something near and something far away that touch each other in the first photo, such as a chimney above a fence post, and move until they touch again.</p>
          <p>The camera in the editor lays the first photo over the live picture and says which way to turn, tilt or walk.</p>
        </div>
        <Spot />
      </section>
      <div className="answers">
        <div>
          <h2>Let it align itself</h2>
          <div className="answer">
            <p>The first photo on the film strip stays where it is. Every photo you add is lined up with it on its own. If a photo has too little in common with the first one, its neighbours help.</p>
            <p>When there is no clear winner, the photo is marked as not sure and stays where it was. You can have a look at the best guess, and keep it if it fits.</p>
          </div>
        </div>
        <div>
          <h2>Or do it by hand</h2>
          <div className="answer">
            <p>Drag the photo to move it. The red ring marks one point of it. Double-click something that is in both photos, such as the corner of a window, and the ring jumps there. Drag it onto the same corner of the first photo, then pull the knob on the ring: the photo turns and grows around that point.</p>
            <p>Arrow keys move the photo by one pixel of the screen, with Shift by ten. When it lies about right, “Snap to the closest match” does the rest.</p>
          </div>
        </div>
      </div>
      <section className="guide-looks" aria-labelledby="looks-title">
        <h2 id="looks-title">Five ways to look at a match</h2>
        <Looks />
      </section>
      <div className="answers">
        <div>
          <h2>Choose the frame</h2>
          <div className="answer">
            <p>The picture is cut to the part that all photos share, in the shape you choose. To put a crooked horizon right, draw a line along it. It counts for all photos at once, so they stay lined up.</p>
          </div>
        </div>
        <div>
          <h2>Make the light alike</h2>
          <div className="answer">
            <p>Automatic cameras expose every photo differently. One slider gives all photos the brightness and the white of the first one. Snow stays snow: only the light is matched, not the season.</p>
          </div>
        </div>
      </div>
      <section aria-labelledby="save-title" className="guide-save">
        <h2 id="save-title">Then save it</h2>
        <dl>
          {saves.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
      <p className="article-actions">
        <a href="/editor/" className="btn primary big">
          Open the editor
        </a>
        <a href="/faq/" className="btn big">
          Questions and answers
        </a>
      </p>
    </article>
  );
}
