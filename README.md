# Bot Evaluador de Proyectos Académicos (Telegram + Gemini + Google Sheets)

Chatbot de **Telegram** desarrollado en **Node.js** que automatiza la evaluación preliminar de documentos académicos (**anteproyectos** e **informes finales/tesis** en formato **PDF** o **DOCX**) utilizando **Google Gemini API** y registra automáticamente los resultados en **Google Sheets** mediante autenticación **OAuth 2.0**.

## Cómo funciona

```mermaid
flowchart LR
    U[Usuario en Telegram] -->|1. /start OAuth 2.0| EXP[Express Server]
    EXP -->|Guarda Refresh Token| TM[tokenManager]
    U -->|2. Sube PDF o DOCX| BOT[Telegraf Bot]
    BOT -->|Extrae texto / sube archivo| AI[Google Gemini API]
    AI -->|JSON estructurado| BOT
    BOT -->|3. Registra evaluación| GS[Google Sheets API]
    BOT -->|4. Reporte formateado| U
```

1. **Autenticación con Google (`/start`):** el bot genera un enlace OAuth 2.0 para que el usuario autorice acceso a Google Sheets y Google Drive (`drive.file`), almacenando el *refresh token* de forma segura por usuario.
2. **Recepción del documento (`/subirarchivo` o envío directo):** acepta archivos `.pdf` (enviados mediante `GoogleAIFileManager`) y `.docx` (extracción de texto con `mammoth`).
3. **Evaluación con IA generativa:** el usuario selecciona si el documento es un **Anteproyecto** o un **Informe Final**; Gemini analiza el documento y devuelve un JSON estructurado con:
   - Título del proyecto y resumen del problema
   - Puntaje de calidad de objetivos (`1–10`)
   - Viabilidad técnica (`ALTA` / `MEDIA` / `BAJA`)
   - Stack tecnológico detectado
   - Observación crítica principal y estado general (`APROBADO` / `REQUIERE CAMBIOS`)
4. **Registro y reporte:** el bot guarda automáticamente la fila de resultados en una hoja de **Google Sheets** y responde en Telegram con el reporte y el enlace directo a la hoja.

## Stack tecnológico

- **Runtime & Backend:** Node.js, Express 5
- **Bot de Telegram:** Telegraf 4
- **Inteligencia Artificial:** `@google/generative-ai` (Google Gemini API)
- **Integración Google:** `googleapis` (OAuth 2.0 + Google Sheets API)
- **Procesamiento de documentos:** `mammoth` (DOCX), `axios`

## Cómo ejecutarlo localmente

### 1. Instalar dependencias

```bash
git clone https://github.com/codeuserbelike/Bot-Telegram.git
cd Bot-Telegram
npm install
```

### 2. Configurar variables de entorno

Crea un archivo `.env` en la raíz del proyecto:

```env
PORT=3000
TELEGRAM_BOT_TOKEN=tu_token_de_botfather
GEMINI_API_KEY=tu_api_key_de_google_ai_studio
GOOGLE_CLIENT_ID=tu_client_id_oauth
GOOGLE_CLIENT_SECRET=tu_client_secret_oauth
REDIRECT_URI=http://localhost:3000/oauth2callback
```

### 3. Iniciar el bot

```bash
node server.js
```

## Estructura del proyecto

```text
Bot-Telegram/
├── server.js          # Servidor Express (OAuth callback) e inicialización de Telegraf
├── botLogic.js        # Comandos, descarga de archivos, prompts Gemini y escritura en Sheets
├── tokenManager.js    # Persistencia local de refresh tokens por usuario de Telegram
├── listar_modelos.js  # Utilidad para consultar modelos disponibles en Gemini
└── package.json
```
