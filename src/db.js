const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dataDir = path.join(__dirname, '..', 'data');
const databasePath = path.join(dataDir, 'condominio.sqlite');

fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(databasePath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    block TEXT,
    number TEXT NOT NULL UNIQUE,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS residents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    unit_id INTEGER,
    vehicle_count INTEGER NOT NULL DEFAULT 1,
    garage_mode TEXT NOT NULL DEFAULT 'draw' CHECK (garage_mode IN ('draw', 'fixed', 'predetermined')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (unit_id) REFERENCES units (id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS garages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    description TEXT,
    available_for_draw INTEGER NOT NULL DEFAULT 1 CHECK (available_for_draw IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS garage_assignments (
    resident_id INTEGER PRIMARY KEY,
    garage_id INTEGER NOT NULL UNIQUE,
    method TEXT NOT NULL CHECK (method IN ('draw', 'fixed', 'predetermined')),
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (resident_id) REFERENCES residents (id) ON DELETE CASCADE,
    FOREIGN KEY (garage_id) REFERENCES garages (id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS kitchen_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    location TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS group_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resident_name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const seedGarages = db.prepare('SELECT COUNT(*) AS total FROM garages').get().total;
if (seedGarages === 0) {
  const insertGarage = db.prepare(
    'INSERT INTO garages (code, description, available_for_draw) VALUES (?, ?, ?)'
  );
  const drawGarages = Array.from({ length: 8 }, (_, index) => ({
    code: `G${String(index + 1).padStart(2, '0')}`,
    description: `Vaga sorteável ${index + 1}`,
    available_for_draw: 1,
  }));

  const fixedGarages = [
    { code: 'G09', description: 'Vaga do síndico', available_for_draw: 0 },
    { code: 'G10', description: 'Vaga do subsíndico', available_for_draw: 0 },
  ];

  [...drawGarages, ...fixedGarages].forEach((garage) => {
    insertGarage.run(garage.code, garage.description, garage.available_for_draw);
  });
}

const seedKitchenItems = db.prepare('SELECT COUNT(*) AS total FROM kitchen_items').get().total;
if (seedKitchenItems === 0) {
  const insertItem = db.prepare(
    'INSERT INTO kitchen_items (name, quantity, location, notes) VALUES (?, ?, ?, ?)'
  );

  [
    ['Pratos', 24, 'Armário principal', 'Conjunto para eventos'],
    ['Copos', 36, 'Armário principal', 'Vidro transparente'],
    ['Talheres', 48, 'Gaveta 1', 'Colheres, garfos e facas'],
    ['Panelas', 6, 'Prateleira inferior', 'Uso geral'],
  ].forEach((item) => insertItem.run(...item));
}

function withTransaction(callback) {
  const transaction = db.transaction(callback);
  return transaction();
}

function listUnits() {
  return db.prepare('SELECT * FROM units ORDER BY number').all();
}

function createUnit(data) {
  const statement = db.prepare('INSERT INTO units (block, number, notes) VALUES (?, ?, ?)');
  const result = statement.run(data.block || null, data.number, data.notes || null);
  return db.prepare('SELECT * FROM units WHERE id = ?').get(result.lastInsertRowid);
}

function listResidents() {
  return db
    .prepare(
      `SELECT residents.*, units.number AS unit_number, units.block AS unit_block
       FROM residents
       LEFT JOIN units ON units.id = residents.unit_id
       ORDER BY residents.name`
    )
    .all();
}

function createResident(data) {
  const statement = db.prepare(
    'INSERT INTO residents (name, email, phone, unit_id, vehicle_count, garage_mode) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const result = statement.run(
    data.name,
    data.email || null,
    data.phone || null,
    data.unit_id || null,
    Number.isInteger(Number(data.vehicle_count)) ? Number(data.vehicle_count) : 1,
    data.garage_mode || 'draw'
  );

  return db.prepare('SELECT * FROM residents WHERE id = ?').get(result.lastInsertRowid);
}

function listGarages() {
  return db
    .prepare(
      `SELECT garages.*, garage_assignments.resident_id, garage_assignments.method,
              residents.name AS resident_name, residents.garage_mode
       FROM garages
       LEFT JOIN garage_assignments ON garage_assignments.garage_id = garages.id
       LEFT JOIN residents ON residents.id = garage_assignments.resident_id
       ORDER BY garages.code`
    )
    .all();
}

function getGarageById(garageId) {
  return db.prepare('SELECT * FROM garages WHERE id = ?').get(garageId);
}

function createGarage(data) {
  const statement = db.prepare(
    'INSERT INTO garages (code, description, available_for_draw) VALUES (?, ?, ?)'
  );
  const result = statement.run(
    data.code,
    data.description || null,
    Number(data.available_for_draw) === 0 ? 0 : 1
  );
  return db.prepare('SELECT * FROM garages WHERE id = ?').get(result.lastInsertRowid);
}

function listKitchenItems() {
  return db.prepare('SELECT * FROM kitchen_items ORDER BY name').all();
}

function createKitchenItem(data) {
  const statement = db.prepare(
    'INSERT INTO kitchen_items (name, quantity, location, notes) VALUES (?, ?, ?, ?)'
  );
  const result = statement.run(
    data.name,
    Number.isInteger(Number(data.quantity)) ? Number(data.quantity) : 0,
    data.location || null,
    data.notes || null
  );
  return db.prepare('SELECT * FROM kitchen_items WHERE id = ?').get(result.lastInsertRowid);
}

function listMessages(limit = 50) {
  return db
    .prepare('SELECT * FROM group_messages ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit);
}

function createMessage(data) {
  const statement = db.prepare(
    'INSERT INTO group_messages (resident_name, message) VALUES (?, ?)'
  );
  const result = statement.run(data.resident_name, data.message);
  return db.prepare('SELECT * FROM group_messages WHERE id = ?').get(result.lastInsertRowid);
}

function setGarageAssignment(residentId, garageId, method) {
  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM garage_assignments WHERE resident_id = ?').run(residentId);
    db.prepare('DELETE FROM garage_assignments WHERE garage_id = ?').run(garageId);
    db.prepare(
      'INSERT INTO garage_assignments (resident_id, garage_id, method) VALUES (?, ?, ?)'
    ).run(residentId, garageId, method);
  });

  transaction();
}

function clearDrawAssignments() {
  db.prepare("DELETE FROM garage_assignments WHERE method = 'draw'").run();
}

function runGarageDraw() {
  return withTransaction(() => {
    clearDrawAssignments();

    const reservedResidents = db
      .prepare(
        `SELECT residents.*, garage_assignments.garage_id
         FROM residents
         JOIN garage_assignments ON garage_assignments.resident_id = residents.id
         WHERE residents.garage_mode IN ('fixed', 'predetermined')`
      )
      .all();

    for (const resident of reservedResidents) {
      const currentGarageId = resident.garage_id;
      const garage = db.prepare('SELECT * FROM garages WHERE id = ?').get(currentGarageId);

      if (!garage) {
        continue;
      }

      db.prepare(
        'INSERT OR REPLACE INTO garage_assignments (resident_id, garage_id, method) VALUES (?, ?, ?)'
      ).run(resident.id, currentGarageId, resident.garage_mode);
    }

    const drawResidents = db
      .prepare(
        `SELECT * FROM residents
         WHERE garage_mode = 'draw'
         ORDER BY RANDOM()`
      )
      .all();

    const availableGarages = db
      .prepare(
        `SELECT * FROM garages
         WHERE available_for_draw = 1
         AND id NOT IN (SELECT garage_id FROM garage_assignments)
         ORDER BY RANDOM()`
      )
      .all();

    if (drawResidents.length > availableGarages.length) {
      throw new Error('Nao ha garagens sorteaveis suficientes para todos os condominos participantes.');
    }

    drawResidents.forEach((resident, index) => {
      const garage = availableGarages[index];
      db.prepare(
        'INSERT INTO garage_assignments (resident_id, garage_id, method) VALUES (?, ?, ?)'
      ).run(resident.id, garage.id, 'draw');
    });

    return db
      .prepare(
        `SELECT residents.name AS resident_name, garages.code AS garage_code, garages.description, garage_assignments.method
         FROM garage_assignments
         JOIN residents ON residents.id = garage_assignments.resident_id
         JOIN garages ON garages.id = garage_assignments.garage_id
         ORDER BY residents.name`
      )
      .all();
  });
}

function getGarageAssignments() {
  return db
    .prepare(
      `SELECT residents.name AS resident_name, residents.garage_mode, garages.code AS garage_code,
              garages.description, garage_assignments.method, garage_assignments.assigned_at
       FROM garage_assignments
       JOIN residents ON residents.id = garage_assignments.resident_id
       JOIN garages ON garages.id = garage_assignments.garage_id
       ORDER BY residents.name`
    )
    .all();
}

module.exports = {
  db,
  createGarage,
  createKitchenItem,
  createMessage,
  createResident,
  createUnit,
  getGarageAssignments,
  listGarages,
  getGarageById,
  listKitchenItems,
  listMessages,
  listResidents,
  listUnits,
  runGarageDraw,
  setGarageAssignment,
};