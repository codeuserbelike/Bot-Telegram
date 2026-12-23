const { GoogleGenerativeAI } = require("@google/generative-ai");
const { GoogleAIFileManager } = require("@google/generative-ai/server");
const { google } = require('googleapis');
const { Markup } = require('telegraf');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');
const tokenManager = require('./tokenManager');


function limpiarMarkdown(texto) {
    if (!texto) return "N/A";

    return String(texto)
        .replace(/\\/g, '\\\\')
        .replace(/_/g, '\\_') 
        .replace(/\*/g, '\\*') 
        .replace(/\[/g, '\\[') 
        .replace(/`/g, '\\`'); 
}

const PROMPT_ANTEPROYECTO = `
Actúa como un jurado académico estricto. Analiza este ANTEPROYECTO.
Responde ESTRICTAMENTE en formato JSON válido (sin markdown).

Estructura JSON requerida:
{
    "titulo_proyecto": "Texto del título",
    "problema_resumen": "Resumen del problema (max 20 palabras)",
    "calidad_objetivos": "Numérico 1-10",
    "viabilidad_tecnica": "ALTA/MEDIA/BAJA (Justificación breve)",
    "stack_tecnologico": "Lista de tecnologías (Array de strings)",
    "feedback_critico": "La debilidad más grande encontrada",
    "estado_general": "APROBADO o REQUIERE CAMBIOS"
}
`;

const PROMPT_INFORME_FINAL = `
Actúa como un jurado de Tesis. Analiza este INFORME FINAL.
Responde ESTRICTAMENTE en formato JSON válido (sin markdown).

Estructura JSON requerida:
{
    "titulo_proyecto": "Texto del título",
    "problema_resumen": "Hallazgo principal (max 20 palabras)",
    "calidad_objetivos": "Numérico 1-10",
    "viabilidad_tecnica": "COMPLETO/INCOMPLETO",
    "stack_tecnologico": "Lista de tecnologías (Array de strings)",
    "feedback_critico": "Observación sobre resultados o formato",
    "estado_general": "APROBADO o REQUIERE CAMBIOS"
}
`;

// Memoria temporal
const pendingFiles = {}; 

// Funciones aux

async function downloadFile(url, filepath) {
    const writer = fs.createWriteStream(filepath);
    const response = await axios({ url, method: 'GET', responseType: 'stream' });
    response.data.pipe(writer);
    return new Promise((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
    });
}

async function guardarEnSheet(oauth2Client, refreshToken, data, tipoDoc) {
    const userAuth = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
    );
    userAuth.setCredentials({ refresh_token: refreshToken });
    const sheets = google.sheets({ version: 'v4', auth: userAuth });

    const request = { 
        resource: { properties: { title: `${tipoDoc} - ${data.titulo_proyecto.substring(0, 15)}...` } } 
    };
    const sheetRes = await sheets.spreadsheets.create(request);
    const spreadsheetId = sheetRes.data.spreadsheetId;

    const stackTexto = Array.isArray(data.stack_tecnologico) 
        ? data.stack_tecnologico.join(', ') 
        : data.stack_tecnologico;

    const filas = [
        ["FECHA", "TIPO", "TÍTULO", "RESUMEN", "PUNTAJE", "VIABILIDAD", "STACK", "FEEDBACK", "ESTADO"],
        [
            new Date().toLocaleDateString(),
            tipoDoc,
            data.titulo_proyecto,
            data.problema_resumen,
            data.calidad_objetivos,
            data.viabilidad_tecnica,
            stackTexto,
            data.feedback_critico,
            data.estado_general
        ]
    ];

    await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: 'A1',
        valueInputOption: 'USER_ENTERED',
        resource: { values: filas }
    });

    return spreadsheetId;
}

//lógica exportada

module.exports = function setupBotLogic(bot, oauth2Client) {
    
    // Configuración Gemini
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const fileManager = new GoogleAIFileManager(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    bot.command('subirarchivo', (ctx) => {
        ctx.reply('📂 *Envía tu archivo ahora* (PDF o DOCX).', { parse_mode: 'Markdown' });
    });

    // Recepción del archivo
    bot.on('document', async (ctx) => {
        const userId = ctx.from.id;
        const doc = ctx.message.document;
        const fileName = doc.file_name.toLowerCase();

        const userRefreshToken = tokenManager.getToken(userId);
        if (!userRefreshToken) return ctx.reply('⛔ *Error:* No estás conectado. Usa /start', { parse_mode: 'Markdown' });
        if (!fileName.endsWith('.pdf') && !fileName.endsWith('.docx')) return ctx.reply('❌ Solo PDF o DOCX.');

        const localPath = path.join(__dirname, `temp_${userId}_${doc.file_name}`);
        
        try {
            await ctx.reply('📥 _Descargando archivo..._', { parse_mode: 'Markdown' });
            const fileLink = await ctx.telegram.getFileLink(doc.file_id);
            await downloadFile(fileLink.href, localPath);

            pendingFiles[userId] = {
                filePath: localPath,
                mimeType: fileName.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                fileName: doc.file_name
            };

            await ctx.reply('🧐 *¿Qué tipo de documento es?*', Markup.inlineKeyboard([
                [Markup.button.callback('📑 Anteproyecto (Propuesta)', 'analizar_anteproyecto')],
                [Markup.button.callback('🎓 Informe Final (Tesis)', 'analizar_final')]
            ]));

        } catch (error) {
            console.error(error);
            ctx.reply('Error descargando.');
        }
    });

    // Acciones de Botones
    bot.action('analizar_anteproyecto', (ctx) => procesar(ctx, 'ANTEPROYECTO', PROMPT_ANTEPROYECTO));
    bot.action('analizar_final', (ctx) => procesar(ctx, 'INFORME FINAL', PROMPT_INFORME_FINAL));

    // Función Central de Procesamiento
    async function procesar(ctx, nombreTipo, promptUsar) {
        const userId = ctx.from.id;
        const fileData = pendingFiles[userId];
        
        if (!fileData) return ctx.reply("⚠️ *Tiempo agotado.* Sube el archivo de nuevo.", { parse_mode: 'Markdown' });

        try {
            await ctx.answerCbQuery();
            // Mensaje de carga bonito
            await ctx.editMessageText(`⏳ _Analizando_ *${nombreTipo}* _con IA..._\n\nEsto puede tardar unos segundos.`, { parse_mode: 'Markdown' });

            let jsonAnalisis;

            // Procesamiento IA
            if (fileData.mimeType === 'application/pdf') {
                const uploadResponse = await fileManager.uploadFile(fileData.filePath, { mimeType: "application/pdf", displayName: nombreTipo });
                const result = await model.generateContent([
                    { fileData: { mimeType: uploadResponse.file.mimeType, fileUri: uploadResponse.file.uri } },
                    { text: promptUsar }
                ]);
                jsonAnalisis = JSON.parse(result.response.text().replace(/```json/g, '').replace(/```/g, '').trim());
            } else {
                const resultText = await mammoth.extractRawText({ path: fileData.filePath });
                const result = await model.generateContent([
                    { text: promptUsar },
                    { text: `CONTENIDO WORD:\n${resultText.value}` }
                ]);
                jsonAnalisis = JSON.parse(result.response.text().replace(/```json/g, '').replace(/```/g, '').trim());
            }

            // Guardar en Sheets
            const userRefreshToken = tokenManager.getToken(userId);
            const sheetId = await guardarEnSheet(oauth2Client, userRefreshToken, jsonAnalisis, nombreTipo);

            // 🎨 DISEÑO DEL MENSAJE FINAL
            const iconoEstado = jsonAnalisis.estado_general.includes('APROBADO') ? '✅' : '⚠️';
            
            await ctx.reply(
`*REPORTE DE EVALUACIÓN* ${iconoEstado}
━━━━━━━━━━━━━━━━━━━
📂 *Tipo:* ${nombreTipo}
📌 *Proyecto:* _${limpiarMarkdown(jsonAnalisis.titulo_proyecto)}_

📊 *Puntaje Objetivos:* ${jsonAnalisis.calidad_objetivos}/10
🚦 *Estado:* *${limpiarMarkdown(jsonAnalisis.estado_general)}*
💡 *Viabilidad:* ${limpiarMarkdown(jsonAnalisis.viabilidad_tecnica)}

📝 *Observación Crítica:*
_${limpiarMarkdown(jsonAnalisis.feedback_critico)}_

🔗 [Ver Detalle en Google Sheets](https://docs.google.com/spreadsheets/d/${sheetId})`, 
            { 
                parse_mode: 'Markdown', 
                disable_web_page_preview: true 
            });

        } catch (error) {
            console.error("Error:", error);
            ctx.reply("❌ *Error en el análisis.* Intenta de nuevo.", { parse_mode: 'Markdown' });
        } finally {
            if (fs.existsSync(fileData.filePath)) fs.unlinkSync(fileData.filePath);
            delete pendingFiles[userId];
        }
    }
};