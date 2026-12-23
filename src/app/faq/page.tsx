import { Title } from "@/ui/Title";
import { pageMetadata } from "../product";
import "../article.css";

export const metadata = pageMetadata("/faq/", "FAQ", "Which photos fit, what “not sure” means, how many photos and which files GhostFrame can open and save.");

const questions = [
  ["Which photos can be lined up?", "Photos of the same thing from about the same place: a street, a building site, a garden, a room. The camera may be turned, closer or further away, and the light and the season may differ. Photos taken from another street corner do not fit, because near and far things have moved against each other."],
  ["How does it find out how they fit?", "It compares the outlines in both photos at hundreds of turns and sizes, each with every possible shift, then refines the best position. Colours and brightness do not matter."],
  ["What does “not sure” mean?", "The best position was hardly better than the next one. That happens with two different places, with rows of equal windows or tiles, with lines that all run the same way like the trunks of a wood, with tiny photos, or when almost everything in the picture has changed. The photo then stays where it was. You can have a look at the best guess, or move it by hand."],
  ["Do the photos need the same size or shape?", "No. Portrait and landscape, old and new cameras can be mixed. The first photo decides what all others are measured against."],
  ["Why is part of my photo cut off?", "Photos taken by hand never cover quite the same area. The picture is cut to the part that all of them share. If you want to keep everything, choose black or white edges under Output."],
  ["How many photos fit into one project?", "36, as on a roll of film. Each file may have up to 35 MB. Photos with more than 4096 pixels on the longer side are reduced to that."],
  ["Which files can I open and save?", "Open: PNG, JPEG, WebP, AVIF and GIF, and HEIC where the browser can read it. Save: a comparison page as HTML, videos as MP4 (WebM in browsers without an MP4 encoder), pictures and contact sheets as JPEG or PNG, and all aligned photos in a ZIP file."],
  ["Can I make one group photo out of several shots?", "Half of it. Line the shots up here and save them as aligned photos. They then lie exactly on top of each other, and a picture editor with layers can take the best face from each one. GhostFrame does not blend faces and does not remove people."],
  ["Do I need camera access?", "No. You can work entirely from saved photos. Camera access is only needed for a new capture."],
  ["How do I keep my work?", "The editor remembers your last project on this device. To keep it for longer or move it to another computer, save it as a project file. It holds the photos, their positions and all settings."],
  ["Where are my files processed?", "On your device, inside this browser tab. Nothing is uploaded, so it also works without a connection."],
] as const;

const data = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) };

export default function Page() {
  return (
    <article className="article">
      <script type="application/ld+json">{JSON.stringify(data)}</script>
      <Title>Questions and answers</Title>
      <dl className="answers">
        {questions.map(([question, answer]) => (
          <div key={question}>
            <dt>{question}</dt>
            <dd>{answer}</dd>
          </div>
        ))}
      </dl>
      <p className="article-actions">
        <a href="/editor/" className="btn primary big">
          Open the editor
        </a>
        <a href="/guide/" className="btn big">
          How it works
        </a>
      </p>
    </article>
  );
}
