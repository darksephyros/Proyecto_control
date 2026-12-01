// Interfaz de los módulos de Dispositivos IoT (Parte 7), Red y ACL (Parte 8) y Auditoría (Parte 9).
// La interfaz solo muestra u oculta controles; quien decide es siempre el módulo correspondiente,
// que vuelve a validar sesión, rol y condiciones en cada operación.

import { createPlatform } from '../core/platform.js';
import { escapeHtml as h, formatDate, describeSchedule } from '../core/util.js';
import { ROLE_PERMISSIONS } from '../core/authz.js';
import { DEVICE_OPERATIONS, ROLES, DEPARTMENTS } from '../data/seed.js';
import { USER_HOSTS } from '../modules/identity.js';
import { EVENT_TYPES } from '../modules/audit.js';
import { COMMON_PORTS } from '../modules/network.js';
import { runCases } from '../tests/cases.js';

const P = createPlatform({ persist: true });
const ui = {
  tab: 'usuarios',
  users: null,
  userFilters: {},
  userResult: null,
  roleResult: null,
  selUser: null,
  showRestricted: false,
  devResult: null,
  devOpResult: null,
  adminResult: null,
  netResult: null,
  netAdminResult: null,
  audit: null,
  auditFilters: {},
  auditAction: null,
  integrity: null,
  tests: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const can = (perm) => Boolean(P.session.user && (ROLE_PERMISSIONS[P.session.user.rol] || []).includes(perm));
const visible = (perm) => can(perm) || ui.showRestricted;

// ------------------------------------------------------------------ componentes
function decisionBox(r, extra = '') {
  if (!r) return '';
  const ok = r.decision === 'PERMITIDO';
  return `<div class="decision ${ok ? 'ok' : 'bad'}" role="status">
    <div class="verdict">${ok ? '✔ PERMITIDO' : '✖ DENEGADO'}</div>
    <div>${h(r.motivo)}</div>
    <div class="meta">Regla: <b>${h(r.regla)}</b>${r.evento ? ` · Evento de auditoría: <b>${h(r.evento)}</b>` : ''}</div>
    ${extra}
  </div>`;
}

const resultBadge = (res) => {
  if (res === 'PERMITIDO') return '<span class="badge b-ok">PERMITIDO</span>';
  if (res === 'DENEGADO') return '<span class="badge b-bad">DENEGADO</span>';
  return `<span class="badge b-gray">${h(res)}</span>`;
};

const sevBadge = (sv) => ({
  crítica: '<span class="badge b-bad">Crítica</span>',
  advertencia: '<span class="badge b-warn">Advertencia</span>',
  info: '<span class="badge b-gray">Info</span>',
}[sv] || h(sv));

const estadoBadge = (e) => ({
  activo: '<span class="badge b-ok">Activo</span>',
  inactivo: '<span class="badge b-gray">Inactivo</span>',
  deshabilitado: '<span class="badge b-bad">Deshabilitado</span>',
}[e] || h(e));

const ICONS = {
  'Cerradura electrónica': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="16" r="1.5"/></svg>',
  'Sensor de acceso': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12a7 7 0 0 1 14 0"/><path d="M8.5 12a3.5 3.5 0 0 1 7 0"/><circle cx="12" cy="12" r="1"/><path d="M12 13v8"/></svg>',
  'Equipo de monitoreo': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="14" height="10" rx="2"/><path d="M16 10l6-3v10l-6-3"/></svg>',
};

function hostOptions(selected, filter = () => true) {
  return P.network.segments.map((s) => {
    const hosts = P.network.hosts.filter((x) => x.vlan === s.vlan && filter(x));
    if (!hosts.length) return '';
    return `<optgroup label="VLAN ${s.vlan} · ${h(s.nombre)}">${hosts.map((x) => `<option value="${h(x.id)}" ${x.id === selected ? 'selected' : ''}>${h(x.id)} — ${h(x.ip)}</option>`).join('')}</optgroup>`;
  }).join('');
}

// ------------------------------------------------------------------ sesión
function renderSession() {
  const u = P.session.user;
  const el = $('#session');
  if (u) {
    el.innerHTML = `<span>Sesión: <span class="who">${h(u.nombre)}</span></span>
      <span class="role">${h(u.rol)} · ${h(u.id)}</span>
      <button class="btn ghost sm" data-action="logout">Cerrar sesión</button>`;
  } else {
    el.innerHTML = `<select id="loginUser" aria-label="Identidad de prueba">
        ${P.directory.list().map((x) => `<option value="${h(x.id)}">${h(x.nombre)} · ${h(x.rol)}${x.estado !== 'activo' ? ' (deshabilitado)' : ''}</option>`).join('')}
      </select>
      <button class="btn ghost sm" data-action="login">Iniciar sesión</button>
      <span class="small" style="color:#cfe8f5">Sin sesión</span>`;
  }
}

// ------------------------------------------------------------------ Sección #9 · Identidades
function refreshUsers() { ui.users = P.directory.query(P.session.user, ui.userFilters); }

const accountBadge = (e) => ({
  activo: '<span class="badge b-ok">Activo</span>',
  deshabilitado: '<span class="badge b-bad">Deshabilitado</span>',
  baja: '<span class="badge b-gray">Baja</span>',
}[e] || h(e));

function renderUsers() {
  const u = P.session.user;
  const q = ui.users;
  const f = ui.userFilters;
  const admin = visible('usuarios:crear');
  const rows = q && q.usuarios ? q.usuarios.map((x) => `<tr class="${ui.selUser === x.id ? 'hit' : ''}">
      <td class="mono"><b>${h(x.id)}</b></td><td>${h(x.nombre)}<br><span class="muted small mono">${h(x.upn)}</span></td>
      <td>${h(x.rol)}</td><td>${h(x.departamento)}</td><td>${accountBadge(x.estado)}</td>
      <td>${h(x.fechaRegistro)}</td><td>${h(x.nivelAcceso)}</td><td class="mono">${h(x.equipo || '—')}</td>
      <td>${x.grupos.map((g) => `<span class="chip">${h(g)}</span>`).join('') || '—'}</td>
      ${admin ? `<td><button class="btn secondary sm" data-action="usr-select" data-id="${h(x.id)}">Seleccionar</button></td>` : ''}
    </tr>`).join('') : '';
  const all = P.directory.list().filter((x) => x.estado !== 'baja');
  const sel = P.directory.get(ui.selUser) || all[0];
  const opts = (list, cur) => list.map((x) => `<option ${x === cur ? 'selected' : ''}>${h(x)}</option>`).join('');
  const hostOpts = (cur) => `<option value="">—</option>${USER_HOSTS.map((x) => `<option ${x === cur ? 'selected' : ''}>${h(x)}</option>`).join('')}`;

  const adminPanels = admin ? `
    <section class="panel admin">
      <h3>Registrar usuario</h3>
      <div class="row">
        <div><label for="nuNombre">Nombre</label><input id="nuNombre" type="text" maxlength="80" placeholder="Diego Vargas"></div>
        <div><label for="nuUpn">UPN (Entra ID)</label><input id="nuUpn" type="text" placeholder="diego.vargas@lab-fcc.example"></div>
      </div>
      <div class="row" style="margin-top:8px">
        <div><label for="nuRol">Rol</label><select id="nuRol">${opts(ROLES, 'Estudiante')}</select></div>
        <div><label for="nuDep">Departamento</label><select id="nuDep">${opts(DEPARTMENTS, DEPARTMENTS[0])}</select></div>
        <div><label for="nuEq">Equipo</label><select id="nuEq">${hostOpts('')}</select></div>
        <div><label for="nuGr">Grupos (coma)</label><input id="nuGr" type="text" placeholder="G-CA-01"></div>
      </div>
      <p class="small muted" style="margin-top:8px">No se piden contraseñas: la autenticación se delega a Microsoft Entra ID.</p>
      <button class="btn" data-action="usr-register">Registrar</button>
    </section>
    <section class="panel admin">
      <h3>Administrar ${sel ? h(`${sel.id} · ${sel.nombre}`) : 'usuario'}</h3>
      <div class="row">
        <div><label for="edUser">Usuario</label><select id="edUser">${all.map((x) => `<option value="${h(x.id)}" ${sel && x.id === sel.id ? 'selected' : ''}>${h(x.id)} · ${h(x.nombre)}</option>`).join('')}</select></div>
        <div><label for="edNombre">Nombre</label><input id="edNombre" type="text" maxlength="80" value="${h(sel?.nombre || '')}"></div>
      </div>
      <div class="row" style="margin-top:8px">
        <div><label for="edDep">Departamento</label><select id="edDep">${opts(DEPARTMENTS, sel?.departamento)}</select></div>
        <div><label for="edEq">Equipo</label><select id="edEq">${hostOpts(sel?.equipo)}</select></div>
        <div><label for="edGr">Grupos (coma)</label><input id="edGr" type="text" value="${h((sel?.grupos || []).join(', '))}"></div>
        <div style="flex:0"><button class="btn" data-action="usr-update">Guardar cambios</button></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div><label for="edRol">Rol</label><select id="edRol">${opts(ROLES, sel?.rol)}</select></div>
        <div style="flex:0"><button class="btn secondary" data-action="usr-role">Asignar rol</button></div>
        <div style="flex:0"><button class="btn secondary" data-action="usr-status" data-estado="activo">Activar</button></div>
        <div style="flex:0"><button class="btn danger" data-action="usr-status" data-estado="deshabilitado">Desactivar</button></div>
        <div style="flex:0"><button class="btn danger" data-action="usr-remove">Dar de baja</button></div>
      </div>
    </section>` : '';

  return `<div class="view-head"><div><h2>Módulo de identidades</h2>
      <p class="muted">Cada rol ve solo las identidades que le corresponden. Solo el Administrador registra, modifica, activa, da de baja o asigna roles.</p></div>
      <button class="btn secondary" data-action="run-part" data-part="3">Ejecutar pruebas de identidades</button></div>
    <section class="panel">
      <div class="row">
        <div><label for="ufTexto">Buscar</label><input id="ufTexto" type="text" value="${h(f.texto || '')}" placeholder="ID, nombre o UPN"></div>
        <div><label for="ufRol">Rol</label><select id="ufRol"><option value="">Todos</option>${ROLES.map((x) => `<option ${f.rol === x ? 'selected' : ''}>${h(x)}</option>`).join('')}</select></div>
        <div><label for="ufEstado">Estado</label><select id="ufEstado"><option value="">Todos</option>${['activo', 'deshabilitado'].map((x) => `<option ${f.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div style="flex:0"><button class="btn" data-action="usr-query">Consultar</button></div>
      </div>
      ${q ? decisionBox(q) : ''}
      ${q && q.decision === 'PERMITIDO' ? `<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>ID</th><th>Nombre / UPN</th><th>Rol</th><th>Departamento</th><th>Estado</th><th>Registro</th><th>Nivel</th><th>Equipo</th><th>Grupos</th>${admin ? '<th></th>' : ''}</tr></thead>
        <tbody>${rows || '<tr><td colspan="10" class="empty">Sin resultados</td></tr>'}</tbody></table></div>` : ''}
    </section>
    ${ui.userResult ? `<section class="panel" id="usrResult" style="margin-top:14px"><h3>Resultado de la última operación</h3>${decisionBox(ui.userResult)}</section>` : ''}
    <div class="grid cols-2" style="margin-top:14px">
      ${adminPanels}
      <section class="panel">
        <h3>Permisos asociados a cada rol</h3>
        <div class="row">
          <div><label for="rpRol">Rol</label><select id="rpRol">${opts(ROLES, ui.rpRol || u?.rol || 'Estudiante')}</select></div>
          <div style="flex:0"><button class="btn" data-action="role-perms">Consultar permisos</button></div>
        </div>
        ${ui.roleResult ? decisionBox(ui.roleResult, ui.roleResult.permisos.length ? `<table style="margin-top:6px"><thead><tr><th>Permiso</th><th>Descripción</th></tr></thead><tbody>${ui.roleResult.permisos.map((x) => `<tr><td class="mono">${h(x.permiso)}</td><td>${h(x.descripcion)}</td></tr>`).join('')}</tbody></table>` : '') : ''}
      </section>
    </div>`;
}

// ------------------------------------------------------------------ Parte 7
function renderDevices() {
  const u = P.session.user;
  const devices = P.iot.list();
  const cards = devices.map((d) => {
    const perms = Object.entries(d.permisos).map(([op, roles]) => `<tr><td>${h(DEVICE_OPERATIONS[op] || op)}</td><td>${roles.map((r) => `<span class="chip">${h(r)}</span>`).join('')}</td></tr>`).join('');
    const lectura = Object.entries(d.lectura).map(([k, v]) => `${h(k)}: <b>${h(String(v))}</b>`).join('<br>');
    const conex = d.conexiones.map((c) => `<span class="chip">${h(c.operacion)} → ${h(c.destino)} ${h(c.protocolo)}/${h(c.puerto)}</span>`).join('');
    return `<article class="panel device ${d.estado !== 'activo' ? 'off' : ''}">
      <div class="head"><div class="icon">${ICONS[d.tipo] || ''}</div>
        <div><div class="title">${h(d.id)}</div><div class="small muted">${h(d.tipo)}</div></div></div>
      <div>${estadoBadge(d.estado)} ${d.confiable ? '<span class="badge b-blue">Confiable</span>' : '<span class="badge b-warn">No confiable</span>'} ${d.restringido ? '<span class="badge b-gray">Restringido</span>' : ''}</div>
      <dl>
        <dt>Nombre</dt><dd>${h(d.nombre)}</dd>
        <dt>Ubicación</dt><dd>${h(d.ubicacion)}</dd>
        <dt>Red</dt><dd class="mono">VLAN ${h(d.vlan)} · ${h(d.ip)}</dd>
        <dt>Nivel de acceso</dt><dd>${h(d.nivelAcceso)} de 3</dd>
        ${d.horarioUso ? `<dt>Horario de uso</dt><dd>${h(describeSchedule(d.horarioUso))}</dd>` : ''}
        <dt>Lectura</dt><dd>${lectura}</dd>
      </dl>
      <details><summary>Permisos asociados</summary>
        <table><tbody>${perms}</tbody></table>
        <div class="small muted" style="margin-top:6px">Operaciones que inicia el dispositivo:</div>${conex}
      </details>
    </article>`;
  }).join('');

  const devSel = (id, sel) => `<select id="${id}">${devices.map((d) => `<option value="${h(d.id)}" ${d.id === sel ? 'selected' : ''}>${h(d.id)} · ${h(d.tipo)}</option>`).join('')}<option value="IOT-LOCK-99">IOT-LOCK-99 · (no existe)</option></select>`;
  const opSel = (id) => `<select id="${id}">${Object.entries(DEVICE_OPERATIONS).map(([k, v]) => `<option value="${k}">${h(v)}</option>`).join('')}</select>`;

  const admin = visible('dispositivos:administrar') ? `
    <section class="panel admin">
      <h3>Administración de dispositivos</h3>
      <div class="row">
        <div><label for="admDev">Dispositivo</label>${devSel('admDev')}</div>
        <div><label for="admOp">Operación</label>${opSel('admOp')}</div>
      </div>
      <label style="margin-top:10px">Roles con permiso</label>
      <div class="checks" id="admRoles">${ROLES.map((r) => `<label><input type="checkbox" value="${h(r)}"> ${h(r)}</label>`).join('')}</div>
      <div class="row" style="margin-top:10px"><div style="flex:0"><button class="btn" data-action="dev-perms">Guardar permisos</button></div></div>
      <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
      <div class="row">
        <div><label for="admEstado">Estado</label><select id="admEstado"><option>activo</option><option>inactivo</option><option>deshabilitado</option></select></div>
        <div><label for="admConf">Confianza</label><select id="admConf"><option value="true">Confiable</option><option value="false">No confiable</option></select></div>
        <div style="flex:0"><button class="btn secondary" data-action="dev-update">Aplicar cambio</button></div>
      </div>
      ${decisionBox(ui.adminResult)}
    </section>` : '';

  return `<div class="view-head"><div><h2>Dispositivos IoT simulados</h2>
      <p class="muted">Todos los dispositivos están en la VLAN 40. Cada solicitud se evalúa con RBAC + ReBAC + ABAC y queda registrada.</p></div>
      <button class="btn secondary" data-action="run-part" data-part="7">Ejecutar pruebas de la Parte 7</button></div>
    <div class="grid cards">${cards}</div>
    <div class="grid cols-2" style="margin-top:14px">
      <section class="panel">
        <h3>Solicitar una operación como ${u ? h(`${u.nombre} (${u.rol})`) : 'usuario sin sesión'}</h3>
        <div class="row">
          <div><label for="reqDev">Dispositivo</label>${devSel('reqDev', ui.lastDev)}</div>
          <div><label for="reqOp">Operación</label>${opSel('reqOp')}</div>
          <div style="flex:0"><button class="btn" data-action="dev-request">Enviar solicitud</button></div>
        </div>
        ${decisionBox(ui.devResult)}
      </section>
      <section class="panel">
        <h3>Operación iniciada por un dispositivo</h3>
        <div class="row">
          <div><label for="dopDev">Dispositivo origen</label>${devSel('dopDev')}</div>
          <div><label for="dopOp">Operación</label><select id="dopOp"><option value="publicar_evento">publicar_evento</option><option value="conectar">conectar</option></select></div>
        </div>
        <div class="row" style="margin-top:8px">
          <div><label for="dopDst">Destino</label><select id="dopDst">${hostOptions('SRV-MON-01')}</select></div>
          <div style="flex:0 1 90px"><label for="dopProto">Protocolo</label><select id="dopProto"><option>tcp</option><option>udp</option></select></div>
          <div style="flex:0 1 90px"><label for="dopPort">Puerto</label><input id="dopPort" type="number" value="8883" min="1" max="65535"></div>
          <div style="flex:0"><button class="btn" data-action="dev-op">Ejecutar</button></div>
        </div>
        ${decisionBox(ui.devOpResult)}
      </section>
      ${admin}
    </div>`;
}

// ------------------------------------------------------------------ Parte 8
function networkSvg() {
  const S = P.network.segments;
  const pos = {
    10: { x: 20, y: 20 }, 20: { x: 355, y: 20 }, 50: { x: 690, y: 20 },
    30: { x: 150, y: 384 }, 40: { x: 560, y: 384 },
  };
  const W = 290; const H = 196;
  const core = { x: 390, y: 276, w: 220, h: 56 };
  const r = ui.netResult && ui.netResult.origen ? ui.netResult : null;
  const color = r ? (r.decision === 'PERMITIDO' ? '#0f8a4b' : '#c0262d') : null;
  const links = S.map((s) => {
    const p = pos[s.vlan];
    const top = p.y < core.y;
    const x1 = p.x + W / 2; const y1 = top ? p.y + H : p.y;
    const x2 = core.x + core.w / 2 + (x1 - 500) * 0.25; const y2 = top ? core.y : core.y + core.h;
    const active = r && (r.origen.vlan === s.vlan || r.destino.vlan === s.vlan);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${active ? color : '#b8c0cf'}" stroke-width="${active ? 4 : 2}" ${active ? 'stroke-dasharray="8 5"' : ''}/>`;
  }).join('');
  const boxes = S.map((s) => {
    const p = pos[s.vlan];
    const hosts = P.network.hosts.filter((x) => x.vlan === s.vlan);
    const rows = hosts.map((x, i) => {
      const hit = r && (r.origen.id === x.id || r.destino.id === x.id);
      return `<text x="${p.x + 12}" y="${p.y + 80 + i * 21}" font-size="12" font-family="Consolas, monospace" fill="${hit ? color : '#172033'}" font-weight="${hit ? 700 : 400}">${hit ? '▶ ' : ''}${h(x.id)}</text>
        <text x="${p.x + W - 12}" y="${p.y + 80 + i * 21}" font-size="11.5" font-family="Consolas, monospace" text-anchor="end" fill="#5b6478">${h(x.ip)}</text>`;
    }).join('');
    return `<g><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="10" fill="#fff" stroke="${s.color}" stroke-width="2"/>
      <rect x="${p.x}" y="${p.y}" width="${W}" height="34" rx="10" fill="${s.color}"/><rect x="${p.x}" y="${p.y + 24}" width="${W}" height="10" fill="${s.color}"/>
      <text x="${p.x + 12}" y="${p.y + 22}" fill="#fff" font-size="14" font-weight="700">VLAN ${s.vlan} · ${h(s.nombre)}</text>
      <text x="${p.x + 12}" y="${p.y + 54}" fill="#5b6478" font-size="11.5" font-family="Consolas, monospace">Red ${h(s.red)} · GW ${h(s.gateway)}</text>
      <line x1="${p.x + 12}" y1="${p.y + 62}" x2="${p.x + W - 12}" y2="${p.y + 62}" stroke="#e2e6ef"/>
      ${rows}</g>`;
  }).join('');
  return `<svg viewBox="0 0 1000 600" role="img" aria-label="Diagrama de segmentación de red del laboratorio">
    ${links}
    <rect x="${core.x}" y="${core.y}" width="${core.w}" height="${core.h}" rx="10" fill="#003b5c"/>
    <text x="500" y="${core.y + 24}" fill="#fff" font-size="14" font-weight="700" text-anchor="middle">FW-CORE · Router / Firewall</text>
    <text x="500" y="${core.y + 42}" fill="#cfe8f5" font-size="11.5" text-anchor="middle">Enlace troncal 802.1Q · ACL entre VLAN</text>
    ${boxes}
  </svg>`;
}

const selDesc = (sel) => {
  if (sel.tipo === 'any') return 'Cualquiera';
  if (sel.tipo === 'misma_vlan') return 'Misma VLAN';
  if (sel.tipo === 'vlan') return sel.valores.map((v) => `VLAN ${v}`).join(', ');
  return sel.valores.join(', ');
};

function renderNetwork() {
  const r = ui.netResult;
  const showRules = visible('red:consultar');
  const adminRules = visible('red:administrar');
  const rules = P.network.rules.map((x, i) => `<tr class="${r && r.regla === x.id ? 'hit' : ''} ${x.habilitada ? '' : 'disabled'}">
      <td>${i + 1}</td><td class="mono"><b>${h(x.id)}</b></td>
      <td>${x.accion === 'permitir' ? '<span class="badge b-ok">Permitir</span>' : '<span class="badge b-bad">Denegar</span>'}</td>
      <td>${h(selDesc(x.origen))}</td><td>${h(selDesc(x.destino))}</td>
      <td class="mono">${h(x.protocolo)}</td><td class="mono">${h(x.puertos === 'any' ? 'any' : x.puertos.join(', '))}</td>
      <td>${h(x.descripcion)}</td>
      <td>${adminRules ? `<button class="btn sm ${x.habilitada ? 'danger' : 'secondary'}" data-action="acl-toggle" data-rule="${h(x.id)}" data-on="${x.habilitada ? 0 : 1}">${x.habilitada ? 'Deshabilitar' : 'Habilitar'}</button>` : (x.habilitada ? '<span class="badge b-ok">Activa</span>' : '<span class="badge b-gray">Inactiva</span>')}</td>
    </tr>`).join('');
  const trace = r && r.traza && r.traza.length ? `<div class="trace">${r.traza.map((t) => `<span class="${t.coincide ? 'm' : ''} ${t.habilitada ? '' : 'x'}">${h(t.regla)}${t.coincide ? ' ✓' : ''}</span>`).join('')}</div><div class="small muted">Reglas revisadas en orden; la primera que coincide decide.</div>` : '';
  const quick = [
    ['EST-PC-01', 'ADM-PC-01', 'tcp', 22, '1 · Estudiantes → Administración'],
    ['IOT-SENS-01', 'ADM-PC-01', 'tcp', 443, '2 · IoT → Administración'],
    ['PROF-PC-01', 'SRV-ACAD-01', 'tcp', 443, '3 · Profesores → Servicio académico'],
    ['ADM-PC-01', 'SRV-MON-01', 'tcp', 22, '4 · Administración → Servidores'],
    ['EST-PC-02', 'SRV-ADM-01', 'tcp', 443, '5 · Estudiantes → Servidor de administración'],
    ['IOT-SENS-01', 'SRV-MON-01', 'tcp', 8883, 'IoT → Broker MQTT (permitido)'],
  ].map(([o, d, pr, pt, t]) => `<button class="btn secondary sm" data-action="net-quick" data-o="${o}" data-d="${d}" data-p="${pr}" data-port="${pt}">${h(t)}</button>`).join(' ');

  const addForm = adminRules ? `<section class="panel admin" style="margin-top:14px">
      <h3>Agregar regla ACL</h3>
      <div class="row">
        <div style="flex:0 1 110px"><label for="nrId">ID</label><input id="nrId" type="text" placeholder="ACL-33"></div>
        <div style="flex:0 1 120px"><label for="nrAcc">Acción</label><select id="nrAcc"><option value="permitir">Permitir</option><option value="denegar">Denegar</option></select></div>
        <div><label for="nrSrc">Origen (VLAN)</label><select id="nrSrc">${P.network.segments.map((s) => `<option value="${s.vlan}">VLAN ${s.vlan} · ${h(s.nombre)}</option>`).join('')}</select></div>
        <div><label for="nrDst">Destino (equipo)</label><select id="nrDst">${hostOptions('SRV-ACAD-01')}</select></div>
        <div style="flex:0 1 90px"><label for="nrProto">Protocolo</label><select id="nrProto"><option>tcp</option><option>udp</option></select></div>
        <div style="flex:0 1 110px"><label for="nrPorts">Puertos</label><input id="nrPorts" type="text" placeholder="8080"></div>
      </div>
      <div class="row" style="margin-top:8px"><div><label for="nrDesc">Descripción</label><input id="nrDesc" type="text" maxlength="160"></div><div style="flex:0"><button class="btn" data-action="acl-add">Agregar antes de ACL-99</button></div></div>
      ${decisionBox(ui.netAdminResult)}
    </section>` : (ui.netAdminResult ? decisionBox(ui.netAdminResult) : '');

  return `<div class="view-head"><div><h2>Segmentación de red y políticas ACL</h2>
      <p class="muted">Cinco VLAN conectadas a un router/firewall central. Las ACL se evalúan en orden con denegación por defecto.</p></div>
      <button class="btn secondary" data-action="run-part" data-part="8">Ejecutar pruebas de la Parte 8</button></div>
    <div class="grid cols-2">
      <section class="panel netmap"><h3>Diagrama de red</h3>${networkSvg()}</section>
      <section class="panel">
        <h3>Simular una comunicación</h3>
        ${visible('red:simular') ? '' : '<div class="notice">Tu rol no tiene el permiso <b>red:simular</b>. Inicia sesión como Administrador, Técnico o Auditor.</div>'}
        <div class="row">
          <div><label for="sOrig">Origen</label><select id="sOrig">${hostOptions(ui.netFlow?.origen || 'EST-PC-01')}</select></div>
          <div><label for="sDst">Destino</label><select id="sDst">${hostOptions(ui.netFlow?.destino || 'ADM-PC-01')}</select></div>
        </div>
        <div class="row" style="margin-top:8px">
          <div><label for="sProto">Protocolo</label><select id="sProto">${['tcp', 'udp', 'icmp'].map((p) => `<option ${ui.netFlow?.protocolo === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
          <div><label for="sPort">Puerto</label><input id="sPort" type="number" min="1" max="65535" value="${h(ui.netFlow?.puerto ?? 22)}"></div>
          <div style="flex:0"><button class="btn" data-action="net-sim">Simular</button></div>
        </div>
        <div class="small muted" style="margin-top:6px">Puertos comunes: ${Object.entries(COMMON_PORTS).map(([p, n]) => `${p} ${n}`).join(' · ')}</div>
        <label style="margin-top:12px">Condiciones del proyecto</label><div>${quick}</div>
        ${decisionBox(r, trace)}
      </section>
    </div>
    ${showRules ? `<section class="panel" style="margin-top:14px"><h3>Reglas ACL (orden de evaluación)</h3>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>ID</th><th>Acción</th><th>Origen</th><th>Destino</th><th>Protocolo</th><th>Puertos</th><th>Descripción</th><th>Estado</th></tr></thead><tbody>${rules}</tbody></table></div></section>`
    : '<div class="notice" style="margin-top:14px">Tu rol no tiene el permiso <b>red:consultar</b>: las reglas ACL no se muestran.</div>'}
    ${addForm}`;
}

// ------------------------------------------------------------------ Parte 9
function refreshAudit() {
  ui.audit = P.audit.query(P.session.user, ui.auditFilters);
  ui.integrity = P.audit.verifyIntegrity();
}

function renderAudit() {
  const integ = ui.integrity || P.audit.verifyIntegrity();
  const a = ui.audit;
  const f = ui.auditFilters;
  const ids = [...new Set(P.audit.all.map((e) => e.identidad.id))];
  const idOpts = ids.map((id) => {
    const e = P.audit.all.find((x) => x.identidad.id === id);
    return `<option value="${h(id)}" ${f.usuario === id ? 'selected' : ''}>${h(id)} · ${h(e.identidad.nombre)}</option>`;
  }).join('');
  const restricted = ui.showRestricted;
  const rows = a && a.decision === 'PERMITIDO' ? [...a.eventos].reverse().map((e) => `<tr>
      <td class="mono">${h(e.id)}</td><td>${h(formatDate(e.fecha))}</td><td>${h(EVENT_TYPES[e.tipo])}<br>${sevBadge(e.severidad)}</td>
      <td><b>${h(e.identidad.id)}</b><br><span class="muted small">${h(e.identidad.nombre)} · ${h(e.identidad.rol)}</span></td>
      <td class="mono">${h(e.recurso)}</td><td>${h(e.operacion)}</td><td>${resultBadge(e.resultado)}</td>
      <td>${h(e.motivo)}</td><td class="mono">${h(e.regla)}</td>
      <td class="mono small" title="${h(e.hash)}">${h(e.hash.slice(0, 10))}…</td>
      ${restricted ? `<td><button class="btn danger sm" data-action="aud-del" data-id="${h(e.id)}">Eliminar</button> <button class="btn secondary sm" data-action="aud-edit" data-id="${h(e.id)}">Editar</button></td>` : ''}
    </tr>`).join('') : '';
  const stats = (() => {
    const all = P.audit.all;
    const den = all.filter((e) => e.resultado === 'DENEGADO').length;
    return `<div class="summary">
      <div class="stat"><span class="muted small">Eventos registrados</span><b>${all.length}</b></div>
      <div class="stat"><span class="muted small">Permitidos</span><b style="color:var(--ok)">${all.length - den}</b></div>
      <div class="stat"><span class="muted small">Denegados</span><b style="color:var(--bad)">${den}</b></div>
      <div class="stat"><span class="muted small">Intentos administrativos no autorizados</span><b>${all.filter((e) => e.tipo === 'INTENTO_ADMIN_NO_AUTORIZADO').length}</b></div>
      <div class="stat"><span class="muted small">Alertas críticas</span><b style="color:var(--bad)">${all.filter((e) => e.severidad === 'crítica').length}</b></div>
    </div>`;
  })();

  return `<div class="view-head"><div><h2>Módulo de auditoría</h2>
      <p class="muted">Bitácora de solo anexado con cadena de hashes SHA-256. Nadie puede modificar ni eliminar eventos.</p></div>
      <button class="btn secondary" data-action="run-part" data-part="9">Ejecutar pruebas de la Parte 9</button></div>
    <div class="integrity ${integ.ok ? 'ok' : 'bad'}">
      <b>${integ.ok ? '✔ Cadena de auditoría íntegra' : '✖ Alteración detectada'}</b>
      <span>${integ.ok ? `${integ.total} eventos verificados · último hash <code>${h((integ.ultimoHash || '').slice(0, 16))}…</code>` : `${h(integ.id)}: ${h(integ.motivo)}`}</span>
      <span style="margin-left:auto;display:flex;gap:6px">
        <button class="btn secondary sm" data-action="aud-verify">Verificar integridad</button>
        ${restricted ? '<button class="btn danger sm" data-action="aud-tamper">Simular manipulación de localStorage</button>' : ''}
      </span>
    </div>
    ${stats}
    <section class="panel">
      <h3>Filtros</h3>
      <div class="row">
        <div><label for="fUser">Usuario o dispositivo</label><select id="fUser"><option value="">Todos</option>${idOpts}</select></div>
        <div><label for="fFrom">Desde</label><input id="fFrom" type="datetime-local" value="${h(f.desdeLocal || '')}"></div>
        <div><label for="fTo">Hasta</label><input id="fTo" type="datetime-local" value="${h(f.hastaLocal || '')}"></div>
        <div><label for="fRes">Recurso (contiene)</label><input id="fRes" type="text" value="${h(f.recurso || '')}" placeholder="IOT-LOCK-01, red:, auditoria…"></div>
        <div><label for="fOut">Resultado</label><select id="fOut"><option value="">Todos</option>${['PERMITIDO', 'DENEGADO'].map((x) => `<option ${f.resultado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label for="fSev">Severidad</label><select id="fSev"><option value="">Todas</option>${['crítica', 'advertencia', 'info'].map((x) => `<option ${f.severidad === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label for="fType">Tipo de evento</label><select id="fType"><option value="">Todos</option>${Object.entries(EVENT_TYPES).map(([k, v]) => `<option value="${k}" ${f.tipo === k ? 'selected' : ''}>${h(v)}</option>`).join('')}</select></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div style="flex:0"><button class="btn" data-action="aud-filter">Consultar</button></div>
        <div style="flex:0"><button class="btn secondary" data-action="aud-clear">Limpiar filtros</button></div>
        <div style="flex:1"></div>
        <div style="flex:0"><button class="btn secondary" data-action="aud-export" data-fmt="csv">Exportar CSV</button></div>
        <div style="flex:0"><button class="btn secondary" data-action="aud-export" data-fmt="json">Exportar JSON</button></div>
      </div>
      ${ui.auditAction ? decisionBox(ui.auditAction) : ''}
    </section>
    <section class="panel" style="margin-top:14px">
      ${a && a.decision !== 'PERMITIDO' ? decisionBox(a) : `<h3>Eventos (${a ? a.eventos.length : 0}) <span class="muted small">· la consulta queda registrada como un evento más</span></h3>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>Fecha y hora</th><th>Tipo</th><th>Identidad</th><th>Recurso</th><th>Operación</th><th>Resultado</th><th>Motivo</th><th>Regla</th><th>Hash</th>${restricted ? '<th>Acciones</th>' : ''}</tr></thead>
      <tbody>${rows || '<tr><td colspan="11" class="empty">Sin eventos para los filtros seleccionados</td></tr>'}</tbody></table></div>`}
    </section>`;
}

// ------------------------------------------------------------------ Pruebas
function renderTests() {
  const t = ui.tests;
  const head = `<div class="view-head"><div><h2>Pruebas de la plataforma</h2>
    <p class="muted">Cada caso se ejecuta en una instancia aislada en memoria con reloj fijo (miércoles 25/11/2026 10:00); no altera los datos ni la bitácora de esta sesión.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn" data-action="run-part" data-part="all">Ejecutar todas</button>
      <button class="btn secondary" data-action="run-part" data-part="3">Identidades</button>
      <button class="btn secondary" data-action="run-part" data-part="7">Parte 7</button>
      <button class="btn secondary" data-action="run-part" data-part="8">Parte 8</button>
      <button class="btn secondary" data-action="run-part" data-part="9">Parte 9</button>
      ${t ? '<button class="btn secondary" data-action="tests-export">Exportar CSV</button>' : ''}
    </div></div>`;
  if (!t) return `${head}<div class="panel empty">Pulsa «Ejecutar todas» para correr los casos de prueba.</div>`;
  const ok = t.filter((x) => x.paso).length;
  const rows = t.map((x) => `<tr>
    <td class="mono"><b>${h(x.id)}</b></td><td>${x.caso ? `<span class="badge b-blue">${h(x.caso)}</span>` : ''}</td>
    <td>${h(x.objetivo)}</td><td class="small">${h(x.configuracion)}</td><td class="small">${h(x.accion)}</td>
    <td>${h(x.esperado)}</td><td><b>${h(x.obtenido)}</b></td><td class="mono small">${h(x.regla || '')}</td>
    <td class="small">${h(x.motivo || '')}${x.verificacion ? `<br><i>${h(x.verificacion)}</i>` : ''}</td>
    <td>${x.paso ? '<span class="badge b-ok">✔ Correcto</span>' : '<span class="badge b-bad">✖ Falla</span>'}</td></tr>`).join('');
  return `${head}<div class="summary"><div class="stat"><span class="muted small">Casos ejecutados</span><b>${t.length}</b></div>
      <div class="stat"><span class="muted small">Correctos</span><b style="color:var(--ok)">${ok}</b></div>
      <div class="stat"><span class="muted small">Fallidos</span><b style="color:${t.length - ok ? 'var(--bad)' : 'inherit'}">${t.length - ok}</b></div></div>
    <section class="panel"><div class="table-wrap"><table><thead><tr><th>ID</th><th>Caso</th><th>Objetivo</th><th>Configuración inicial</th><th>Acción</th><th>Esperado</th><th>Obtenido</th><th>Regla</th><th>Motivo</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

// ------------------------------------------------------------------ render y eventos
function render() {
  // Conserva lo que el usuario eligió en los formularios entre un render y otro.
  const kept = {};
  document.querySelectorAll('#view select[id], #view input[id]').forEach((el) => {
    kept[el.id] = el.type === 'checkbox' ? null : el.value;
  });
  renderSession();
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
  const views = { usuarios: renderUsers, dispositivos: renderDevices, red: renderNetwork, auditoria: renderAudit, pruebas: renderTests };
  $('#view').innerHTML = views[ui.tab]();
  Object.entries(kept).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (!el || v === null || ['admEstado', 'admConf', 'fUser', 'fFrom', 'fTo', 'fRes', 'fOut', 'fType', 'fSev', 'ufTexto', 'ufRol', 'ufEstado', 'edUser', 'edNombre', 'edDep', 'edEq', 'edGr', 'edRol', 'rpRol'].includes(id)) return;
    if (el.tagName === 'SELECT' && ![...el.options].some((o) => o.value === v)) return;
    el.value = v;
  });
  if (ui.tab === 'dispositivos') syncAdminChecks();
  const edUser = $('#edUser');
  if (edUser) edUser.onchange = () => { ui.selUser = edUser.value; render(); };
}

function syncAdminChecks() {
  const dev = $('#admDev'); const op = $('#admOp');
  if (!dev) return;
  const update = () => {
    const d = P.iot.get(dev.value);
    const roles = d ? (d.permisos[op.value] || []) : [];
    document.querySelectorAll('#admRoles input').forEach((c) => { c.checked = roles.includes(c.value); });
    if (d) { $('#admEstado').value = d.estado; $('#admConf').value = String(d.confiable); }
  };
  dev.onchange = update; op.onchange = update; update();
}

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

const toIso = (local) => (local ? new Date(local).toISOString() : '');

const withEvent = (r) => ({ ...r, evento: r.evento || P.audit.all.at(-1)?.id });

const csv = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);

const actions = {
  'usr-query'() { ui.userFilters = { texto: $('#ufTexto').value, rol: $('#ufRol').value, estado: $('#ufEstado').value }; refreshUsers(); },
  'usr-select'(el) { ui.selUser = el.dataset.id; },
  'usr-register'() {
    const datos = { nombre: $('#nuNombre').value, upn: $('#nuUpn').value.trim(), rol: $('#nuRol').value, departamento: $('#nuDep').value, grupos: csv($('#nuGr').value) };
    if ($('#nuEq').value) datos.equipo = $('#nuEq').value;
    ui.userResult = withEvent(P.directory.register(P.session.user, datos)); refreshUsers();
  },
  'usr-update'() {
    const id = $('#edUser').value;
    const cur = P.directory.get(id) || {};
    const form = { nombre: $('#edNombre').value.trim(), departamento: $('#edDep').value, grupos: csv($('#edGr').value), equipo: $('#edEq').value || null };
    // Solo se envían los campos que cambiaron.
    const cambios = Object.fromEntries(Object.entries(form).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(cur[k] ?? (k === 'grupos' ? [] : null))));
    ui.selUser = id;
    ui.userResult = Object.keys(cambios).length
      ? withEvent(P.directory.update(P.session.user, id, cambios))
      : { decision: 'DENEGADO', regla: 'VAL-USR', motivo: 'No hay cambios que guardar' };
    refreshUsers();
  },
  'usr-role'() { const id = $('#edUser').value; ui.selUser = id; ui.userResult = withEvent(P.directory.assignRole(P.session.user, id, $('#edRol').value)); refreshUsers(); },
  'usr-status'(el) { const id = $('#edUser').value; ui.selUser = id; ui.userResult = withEvent(P.directory.setStatus(P.session.user, id, el.dataset.estado)); refreshUsers(); },
  'usr-remove'() { const id = $('#edUser').value; ui.userResult = withEvent(P.directory.remove(P.session.user, id)); ui.selUser = null; refreshUsers(); },
  'role-perms'() { ui.rpRol = $('#rpRol').value; ui.roleResult = P.directory.rolePermissions(P.session.user, ui.rpRol); },
  login() { const r = P.session.login($('#loginUser').value); if (r.decision !== 'PERMITIDO') alert(`Inicio de sesión denegado: ${r.motivo}`); resetResults(); },
  logout() { P.session.logout(); resetResults(); },
  'dev-request'() { ui.lastDev = $('#reqDev').value; ui.devResult = P.iot.requestUserOperation(P.session.user, $('#reqDev').value, $('#reqOp').value); },
  'dev-op'() { ui.devOpResult = P.iot.requestDeviceOperation($('#dopDev').value, $('#dopOp').value, $('#dopDst').value, $('#dopProto').value, Number($('#dopPort').value)); },
  'dev-perms'() {
    const roles = [...document.querySelectorAll('#admRoles input:checked')].map((c) => c.value);
    ui.adminResult = withEvent(P.iot.updatePermissions(P.session.user, $('#admDev').value, $('#admOp').value, roles));
  },
  'dev-update'() { ui.adminResult = withEvent(P.iot.updateDevice(P.session.user, $('#admDev').value, { estado: $('#admEstado').value, confiable: $('#admConf').value === 'true' })); },
  'net-sim'() {
    ui.netFlow = { origen: $('#sOrig').value, destino: $('#sDst').value, protocolo: $('#sProto').value, puerto: Number($('#sPort').value) };
    ui.netResult = withEvent(P.network.simulate(P.session.user, ui.netFlow));
  },
  'net-quick'(el) {
    ui.netFlow = { origen: el.dataset.o, destino: el.dataset.d, protocolo: el.dataset.p, puerto: Number(el.dataset.port) };
    ui.netResult = withEvent(P.network.simulate(P.session.user, ui.netFlow));
  },
  'acl-toggle'(el) { ui.netAdminResult = withEvent(P.network.setRuleEnabled(P.session.user, el.dataset.rule, el.dataset.on === '1')); },
  'acl-add'() {
    const puertos = $('#nrPorts').value.split(',').map((x) => x.trim()).filter(Boolean).map(Number);
    ui.netAdminResult = withEvent(P.network.addRule(P.session.user, {
      id: $('#nrId').value.trim().toUpperCase(), accion: $('#nrAcc').value,
      origen: { tipo: 'vlan', valores: [Number($('#nrSrc').value)] }, destino: { tipo: 'host', valores: [$('#nrDst').value] },
      protocolo: $('#nrProto').value, puertos: puertos.length ? puertos : 'any', descripcion: $('#nrDesc').value.trim(),
    }));
  },
  'aud-filter'() {
    ui.auditFilters = {
      usuario: $('#fUser').value, recurso: $('#fRes').value, resultado: $('#fOut').value, tipo: $('#fType').value, severidad: $('#fSev').value,
      desdeLocal: $('#fFrom').value, hastaLocal: $('#fTo').value, desde: toIso($('#fFrom').value), hasta: toIso($('#fTo').value),
    };
    ui.auditAction = null; refreshAudit();
  },
  'aud-clear'() { ui.auditFilters = {}; ui.auditAction = null; refreshAudit(); },
  'aud-export'(el) {
    const r = P.audit.export(P.session.user, el.dataset.fmt, ui.auditFilters);
    ui.auditAction = { ...r, motivo: r.decision === 'PERMITIDO' ? `Exportados ${r.total} eventos en ${el.dataset.fmt.toUpperCase()}` : r.motivo, evento: P.audit.all.at(-1).id };
    if (r.contenido) download(`auditoria.${el.dataset.fmt}`, r.contenido, el.dataset.fmt === 'json' ? 'application/json' : 'text/csv;charset=utf-8');
    ui.integrity = P.audit.verifyIntegrity();
  },
  'aud-del'(el) { ui.auditAction = { ...P.audit.delete(P.session.user, el.dataset.id), evento: P.audit.all.at(-1).id }; refreshAudit(); },
  'aud-edit'(el) { ui.auditAction = { ...P.audit.update(P.session.user, el.dataset.id, { resultado: 'PERMITIDO' }), evento: P.audit.all.at(-1).id }; refreshAudit(); },
  'aud-verify'() { ui.integrity = P.audit.verifyIntegrity(); },
  'aud-tamper'() {
    // Simula a alguien que edita localStorage a mano: cambia un DENEGADO por PERMITIDO.
    const raw = P.storage.get('auditoria', []);
    const i = raw.findIndex((e) => e.resultado === 'DENEGADO');
    if (i === -1) { alert('No hay eventos denegados que manipular'); return; }
    raw[i].resultado = 'PERMITIDO';
    P.storage.set('auditoria', raw);
    ui.integrity = P.audit.verifyIntegrity(raw);
    ui.auditAction = { decision: 'DENEGADO', regla: 'SHA-256', motivo: `Se modificó ${raw[i].id} directamente en localStorage. La verificación lo detecta; la copia en memoria permanece intacta y se reescribe con el siguiente evento.` };
  },
  'run-part'(el) {
    const part = el.dataset.part;
    ui.tests = runCases(part === 'all' ? null : Number(part));
    ui.tab = 'pruebas';
  },
  'tests-export'() {
    const cols = ['id', 'caso', 'objetivo', 'configuracion', 'accion', 'esperado', 'obtenido', 'regla', 'motivo', 'paso'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    download('resultados-pruebas.csv', [cols.join(','), ...ui.tests.map((t) => cols.map((c) => esc(t[c])).join(','))].join('\n'), 'text/csv;charset=utf-8');
  },
};

function resetResults() {
  ui.userResult = ui.roleResult = null; ui.selUser = null; ui.users = null;
  if (ui.tab === 'usuarios') refreshUsers();
  ui.devResult = ui.devOpResult = ui.adminResult = ui.netResult = ui.netAdminResult = ui.auditAction = null;
  ui.audit = null;
  if (ui.tab === 'auditoria') refreshAudit();
}

document.addEventListener('click', (ev) => {
  const tab = ev.target.closest('#tabs button');
  if (tab) {
    ui.tab = tab.dataset.tab;
    if (ui.tab === 'auditoria') refreshAudit();
    if (ui.tab === 'usuarios') refreshUsers();
    render(); return;
  }
  const el = ev.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) { actions[el.dataset.action](el); render(); }
});

$('#showRestricted').addEventListener('change', (e) => { ui.showRestricted = e.target.checked; render(); });
$('#resetDemo').addEventListener('click', () => {
  if (confirm('Esto borra los datos de demostración guardados en este navegador (dispositivos, ACL, sesión y bitácora). ¿Continuar?')) {
    P.storage.clear(); location.reload();
  }
});

// Navegación directa por hash (#red, #auditoria, ...) útil para capturas de evidencia.
const initial = location.hash.replace('#', '');
if (['usuarios', 'dispositivos', 'red', 'auditoria', 'pruebas'].includes(initial)) ui.tab = initial;
if (ui.tab === 'auditoria') refreshAudit();
if (ui.tab === 'usuarios') refreshUsers();
if (ui.tab === 'pruebas') ui.tests = runCases();
render();
