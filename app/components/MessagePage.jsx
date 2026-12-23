import "./MessagePage.css";

// La carte centrée partagée par la page 404 et la page d'erreur : même
// présentation, seul le contenu change.
export default function MessagePage({ title, children, actions, hint }) {
    return (
        <main className="msgPage">
            <div className="msgPage-card">
                {/* eslint-disable-next-line @next/next/no-img-element -- une page d'erreur ne doit pas dépendre du service d'images */}
                <img src="/icon.png" alt="Bethel Dworp" className="msgPage-logo" />
                <h1 className="msgPage-title">{title}</h1>
                {children}
                <div className="msgPage-actions">{actions}</div>
                {hint ? <p className="msgPage-hint">{hint}</p> : null}
            </div>
        </main>
    );
}
