const express = require('express');
const path = require('path');
const {
  createGarage,
  createKitchenItem,
  createMessage,
  createResident,
  createUnit,
  db,
  getGarageById,
  getGarageAssignments,
  listGarages,
  listKitchenItems,
  listMessages,
  listResidents,
  listUnits,
  runGarageDraw,
  setGarageAssignment,
} = require('./db');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));

function wrapAsync(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function parseIntOrNull(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseVehicleCount(value) {
  const parsed = parseIntOrNull(value);
  return parsed === null ? 1 : Math.max(parsed, 0);
}

function resolveGarageMode({ vehicleCount, requestedMode }) {
  if (requestedMode === 'fixed') {
    return 'fixed';
  }

  if (requestedMode === 'predetermined') {
    return 'predetermined';
  }

  return vehicleCount <= 1 ? 'predetermined' : 'draw';
}

function buildReservationDocument({ residentName, unitNumber, eventDate, eventTime, observations }) {
  return [
    'RESERVA DO SALAO DE FESTAS',
    '--------------------------',
    `Condominio: ${process.env.CONDOMINIO_NAME || 'Condominio Residencial'}`,
    `Morador: ${residentName || 'Nao informado'}`,
    `Unidade: ${unitNumber || 'Nao informada'}`,
    `Data: ${eventDate || 'Nao informada'}`,
    `Horario: ${eventTime || 'Nao informado'}`,
    `Observacoes: ${observations || 'Nenhuma'}`,
    '',
    'Responsavel pela conferencia deve validar horario, limpeza e regras de uso.',
  ].join('\n');
}

function buildKitchenListDocument(items) {
  const lines = [
    'RELACAO DE UTENSILIOS DA COZINHA DO SALAO DE FESTAS',
    '--------------------------------------------------',
  ];

  if (!items.length) {
    lines.push('Nenhum utensilio cadastrado.');
    return lines.join('\n');
  }

  items.forEach((item) => {
    lines.push(`${item.name} - quantidade: ${item.quantity} - local: ${item.location || 'Nao informado'}`);
  });

  return lines.join('\n');
}

app.get('/api/summary', (req, res) => {
  const summary = {
    units: db.prepare('SELECT COUNT(*) AS total FROM units').get().total,
    residents: db.prepare('SELECT COUNT(*) AS total FROM residents').get().total,
    garages: db.prepare('SELECT COUNT(*) AS total FROM garages').get().total,
    kitchenItems: db.prepare('SELECT COUNT(*) AS total FROM kitchen_items').get().total,
    messages: db.prepare('SELECT COUNT(*) AS total FROM group_messages').get().total,
    assignments: db.prepare('SELECT COUNT(*) AS total FROM garage_assignments').get().total,
  };

  res.json(summary);
});

app.get('/api/units', (req, res) => {
  res.json(listUnits());
});

app.post(
  '/api/units',
  wrapAsync((req, res) => {
    const unit = createUnit(req.body);
    res.status(201).json(unit);
  })
);

app.get('/api/residents', (req, res) => {
  res.json(listResidents());
});

app.post(
  '/api/residents',
  wrapAsync((req, res) => {
    const vehicleCount = parseVehicleCount(req.body.vehicle_count);
    const garageMode = resolveGarageMode({
      vehicleCount,
      requestedMode: req.body.garage_mode,
    });

       if (garageMode === 'fixed') {
         const garageId = parseIntOrNull(req.body.garage_id);
         if (!garageId) {
           return res.status(400).json({ error: 'Informe garage_id para vagas fixas.' });
         }
           
         const garage = getGarageById(garageId);
         if (!garage) {
           return res.status(400).json({ error: 'A garagem informada não existe.' });
         }
           
         const resident = createResident({
           ...req.body,
           vehicle_count: vehicleCount,
           garage_mode: garageMode,
         });
         setGarageAssignment(resident.id, garageId, garageMode);
         return res.status(201).json(resident);
       }

    const resident = createResident({
      ...req.body,
      vehicle_count: vehicleCount,
      garage_mode: garageMode,
    });

    res.status(201).json(resident);
  })
);

app.get('/api/garages', (req, res) => {
  res.json(listGarages());
});

app.post(
  '/api/garages',
  wrapAsync((req, res) => {
    const garage = createGarage(req.body);
    res.status(201).json(garage);
  })
);

app.get('/api/kitchen-items', (req, res) => {
  res.json(listKitchenItems());
});

app.post(
  '/api/kitchen-items',
  wrapAsync((req, res) => {
    const item = createKitchenItem(req.body);
    res.status(201).json(item);
  })
);

app.get('/api/messages', (req, res) => {
  res.json(listMessages());
});

app.post(
  '/api/messages',
  wrapAsync((req, res) => {
    const message = createMessage(req.body);
    res.status(201).json(message);
  })
);

app.post('/api/garage-draw', (req, res) => {
  try {
    const assignments = runGarageDraw();
    res.json({ assignments });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/garage-assignments', (req, res) => {
  res.json(getGarageAssignments());
});

app.get('/api/documents/party-hall-reservation', (req, res) => {
  const documentText = buildReservationDocument({
    residentName: req.query.residentName,
    unitNumber: req.query.unitNumber,
    eventDate: req.query.eventDate,
    eventTime: req.query.eventTime,
    observations: req.query.observations,
  });

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="reserva-salao-festas.txt"');
  res.send(documentText);
});

app.get('/api/documents/kitchen-utensils', (req, res) => {
  const items = listKitchenItems().filter((item) => item.quantity > 0);
  const documentText = buildKitchenListDocument(items);

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="utensilios-cozinha.txt"');
  res.send(documentText);
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

app.listen(port, () => {
  console.log(`Sistema de condominio rodando em http://localhost:${port}`);
});