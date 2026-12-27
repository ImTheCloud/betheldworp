import "./DotList.css";

/**
 * Des points reliés par un trait, comme la ligne du temps du programme.
 * @param items     [{ title, text }], l'un des deux suffit
 * @param rowOnWide sur grand écran, les points se suivent sur une ligne
 */
export default function DotList({ items, rowOnWide = false }) {
    return (
        <ul className={`dots${rowOnWide ? " dots--row" : ""}`}>
            {items.map(({ title, text }) => (
                <li key={title || text} className="dots-item">
                    {title && <strong className="dots-title">{title}</strong>}
                    {text && <span className="dots-text">{text}</span>}
                </li>
            ))}
        </ul>
    );
}
