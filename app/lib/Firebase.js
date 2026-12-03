import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
    apiKey: "AIzaSyATfKWzTiu0K-bIgstl4cNaWi00X0MqGro",
    authDomain: "betheldworp.firebaseapp.com",
    projectId: "betheldworp",
    storageBucket: "betheldworp.firebasestorage.app",
    messagingSenderId: "783281883908",
    appId: "1:783281883908:web:d2d3be7da7286725b31e51",
    measurementId: "G-QQC8KW5G0W"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Firestore sans cache persistant, partout.
//
// Le site public ne lit plus Firestore depuis le navigateur (voir
// app/lib/publicContent.js) : il n'y écrit que les compteurs de visites, les
// propositions d'églises et les inscriptions à la newsletter. Le cache partagé
// entre onglets (persistentMultipleTabManager) n'avait donc plus rien à
// garder, et c'est lui qui faisait refuser l'accès à l'admin quand un onglet
// du site restait ouvert à côté. Il est retiré.
const db = getFirestore(app);

export { db };
