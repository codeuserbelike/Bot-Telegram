require('dotenv').config();
const express = require('express');
const { google } = require('googleapis');
const { Telegraf } = require('telegraf');
const setupBotLogic = require('./botLogic');
const tokenManager = require('./tokenManager');

const app = express();
const PORT = process.env.PORT || 3000;

// Configuración Clientes
const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.REDIRECT_URI
);

const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);

// Inicializar Lógica
setupBotLogic(bot, oauth2Client);

// --- RUTAS OAUTH ---

app.get('/auth', (req, res) => {
    res.send('Ve a Telegram para iniciar.');
});

app.get('/oauth2callback', async (req, res) => {
    const { code, state } = req.query; // 'state' es el Telegram ID
    
    if (!code) return res.send('Error: No code received');

    try {
        const { tokens } = await oauth2Client.getToken(code);
        
        console.log('🔑 Token recibido para usuario %s. ¿Refresh Token incluido?: %s', String(state), tokens.refresh_token ? "SÍ" : "NO");

        if (tokens.refresh_token) {
            // GUARDAR EN DISCO
            tokenManager.saveToken(state, tokens.refresh_token);
            
            bot.telegram.sendMessage(state, '🎉 **¡Cuenta conectada con éxito!**\nAhora envíame tu archivo PDF o DOCX para analizarlo.');
            res.send('<h1>¡Conectado! Ya puedes cerrar esta ventana.</h1>');
        } else {
            bot.telegram.sendMessage(state, '⚠️ Hubo un problema. Google no envió el token de larga duración. Intenta /start de nuevo.');
            res.send('<h1>Error: No Refresh Token.</h1>');
        }
        
    } catch (error) {
        console.error('Error Auth:', error);
        res.status(500).send('Error de autenticación');
    }
});

// comandos BOT

bot.start((ctx) => {
    const userId = ctx.from.id;

    // Verificar si ya tenemos token guardado
    const existingToken = tokenManager.getToken(userId);
    if (existingToken) {
        return ctx.reply('✅ Tu cuenta ya está conectada. Simplemente envía tu archivo o usa /subirarchivo.');
    }

    // Generar URL forzando el Consentimiento
    const authUrl = oauth2Client.generateAuthUrl({
        access_type: 'offline', // Pide acceso offline (Refresh Token)
        scope: [
            'https://www.googleapis.com/auth/spreadsheets',
            'https://www.googleapis.com/auth/drive.file'
        ],
        prompt: 'consent', // token siempre
        state: userId.toString()
    });

    ctx.reply(`👋 ¡Hola! Soy tu Asistente de Proyectos.\n\nPara que pueda guardar los reportes en tu cuenta, necesito autorización:\n\n👉 ${authUrl}`);
});

// Arrancar
app.listen(PORT, () => console.log(`🚀 Servidor corriendo en puerto ${PORT}`));
bot.launch();

// Cierre seguro
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));