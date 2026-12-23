import { DesignNote } from "@/design/DesignSwitch";
import { Title } from "@/ui/Title";
import { pageMetadata } from "../product";
import { ClearWork } from "./ClearWork";
import "../article.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "Your photos are aligned and saved on your own device. What this browser keeps, and how to clear it.");

export default function Page() {
  return (
    <article className="article">
      <Title>Privacy</Title>
      <p className="lead">Your photos stay on this device. There is no server behind this page that could receive them.</p>
      <div className="answers">
        <div>
          <h2>What happens to your photos</h2>
          <div className="answer">
            <p>They are opened, compared, drawn and saved by this page, in this tab. You can switch off your connection after opening it and everything goes on working.</p>
          </div>
        </div>
        <div>
          <h2>What this browser keeps</h2>
          <div className="answer">
            <p>The project you are working on with its photos, so that you can go on next time, and your choice of language and colours. Other people who use this browser could open it too.</p>
            <p>If you change the project in two tabs, both versions stay. The older one is offered on your next three visits, for two weeks at most.</p>
            <ClearWork />
          </div>
        </div>
        <div>
          <h2>The camera</h2>
          <div className="answer">
            <p>It is only switched on when you open it in the editor, and off again when you close it. Its picture is not recorded. Only the photos you take are kept in your project.</p>
          </div>
        </div>
        <div>
          <h2>What is inside the files you save</h2>
          <div className="answer">
            <p>Pictures, videos and pages are drawn anew. They hold nothing of what your camera wrote into the originals, such as the place.</p>
            <p>A project file is different: it contains your original photos with everything the camera wrote into them. Keep that in mind before you pass it on.</p>
          </div>
        </div>
        <div>
          <h2>What this site loads</h2>
          <div className="answer">
            <p>Its own pages, typeface and sample photos, all from the same address. There is no advertising and nothing that follows you. As with every website, the company that hosts it sees that a page was requested.</p>
            <DesignNote />
          </div>
        </div>
      </div>
    </article>
  );
}
