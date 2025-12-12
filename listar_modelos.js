//CORRER SI NO HAY UN MODELO ASEGURADO

require('dotenv').config(); 
const axios = require('axios');

const API_KEY = process.env.GEMINI_API_KEY;

if (!API_KEY) {
    console.error("❌ Error: No se encontró GEMINI_API_KEY en el archivo .env");
    process.exit(1);
}

async function obtenerModelosDisponibles() {
    console.log("🔍 Consultando a Google qué modelos tienes habilitados...");
    
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${API_KEY}`;

    try {
        const response = await axios.get(url);
        const modelos = response.data.models;

        console.log(`\n✅ Se encontraron ${modelos.length} modelos disponibles:\n`);

        const modelosChat = modelos.filter(m => 
            m.supportedGenerationMethods.includes("generateContent")
        );

        modelosChat.forEach(modelo => {
            console.log(`🔹 Nombre: ${modelo.name}`);
            console.log(`   Versión: ${modelo.version}`);
            console.log(`   Descripción: ${modelo.description.substring(0, 60)}...`);
            console.log("------------------------------------------------");
        });

        console.log("\n💡 TIP: Copia el 'Nombre' tal cual (ej: 'models/gemini-pro') y úsalo en tu código.");

    } catch (error) {
        console.error("❌ Error conectando con Google:", error.message);
        if (error.response) {
            console.error("Detalle:", error.response.data);
        }
    }
}

obtenerModelosDisponibles();