const fs = require('fs');
const path = require('path');

const TOKENS_FILE = path.join(__dirname, 'tokens.json');

// Inicializar archivo si no existe
if (!fs.existsSync(TOKENS_FILE)) {
    fs.writeFileSync(TOKENS_FILE, JSON.stringify({}, null, 2));
}

function _loadAllTokens() {
    try {
        const data = fs.readFileSync(TOKENS_FILE, 'utf8');
        return data ? JSON.parse(data) : {};
    } catch (error) {
        console.error("⚠️ Error leyendo tokens, iniciando vacío:", error);
        return {};
    }
}

function getToken(userId) {
    const tokens = _loadAllTokens();
    // Convertir a stribg
    return tokens[String(userId)];
}

function saveToken(userId, token) {
    const tokens = _loadAllTokens();
    tokens[String(userId)] = token;
    
    try {
        fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
        console.log(`💾 Token guardado en disco para: ${userId}`);
    } catch (error) {
        console.error("❌ Error escribiendo en disco:", error);
    }
}

module.exports = { getToken, saveToken };