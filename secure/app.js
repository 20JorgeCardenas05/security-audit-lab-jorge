/**
 * Cliente seguro — sin XSS, sin credenciales en URL, sin manejo manual de tokens.
 * El backend setea la sesión vía cookie HttpOnly + SameSite=Strict.
 */

function setOutput(text) {
    document.getElementById('output').textContent = String(text);
}

async function login() {
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    if (!username || !password) {
        setOutput('Completa todos los campos');
        return;
    }

    try {
        const res = await fetch('/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            setOutput(data.error || `Error ${res.status}`);
            return;
        }
        setOutput(`Bienvenido ${data.user?.username ?? ''}`);
    } catch (err) {
        setOutput('Error de red');
    }
}

async function getUsers() {
    try {
        const res = await fetch('/users', { credentials: 'same-origin' });
        if (!res.ok) {
            setOutput(`Error ${res.status}`);
            return;
        }
        const data = await res.json();
        setOutput(JSON.stringify(data, null, 2));
    } catch {
        setOutput('Error de red');
    }
}

async function saveUser() {
    const username = prompt('Usuario (solo [A-Za-z0-9_.-], 1-64 chars):');
    const password = prompt('Contraseña (mínimo 8 chars):');
    if (!username || !password) {
        setOutput('Operación cancelada');
        return;
    }

    try {
        const res = await fetch('/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));
        setOutput(res.ok ? 'Usuario creado' : (data.error || `Error ${res.status}`));
    } catch {
        setOutput('Error de red');
    }
}
