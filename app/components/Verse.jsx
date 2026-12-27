import "./Verse.css";

/** Un verset, le même partout sur le site : du texte simple, sans cadre ni fond. */
export default function Verse({ text, reference }) {
    return (
        <figure className="verse">
            <blockquote className="verse-text">{text}</blockquote>
            <figcaption className="verse-ref">{reference}</figcaption>
        </figure>
    );
}
