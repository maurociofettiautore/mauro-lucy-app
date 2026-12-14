import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
const firebaseConfig = {
apiKey: "AIzaSyAaZBqg0VImTICmsmVqXieDL_qKcFLzCeo",
authDomain: "mauro-lucy-official-app.firebaseapp.com",
projectId: "mauro-lucy-official-app",
storageBucket: "mauro-lucy-official-app.firebasestorage.app",
messagingSenderId: "892299198928",
appId: "1:892299198928:web:1384040a41c06edb17f9d5",
measurementId: "G-7LXVZVT25Y"
};
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
