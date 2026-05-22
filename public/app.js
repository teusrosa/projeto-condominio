const api = {
  async get(path) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return response.json();
  },
  async post(path, payload) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : await response.text();

    if (!response.ok) {
      throw new Error(data.error || data);
    }

    return data;
  },
};

function formDataToObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function renderList(element, items, renderer, emptyText = 'Nenhum registro encontrado.') {
  if (!items.length) {
    element.innerHTML = `<p class="empty">${emptyText}</p>`;
    return;
  }

  element.innerHTML = items.map(renderer).join('');
}

async function refreshSummary() {
  const summary = await api.get('/api/summary');
  document.querySelector('#summaryCard strong').textContent = `${summary.residents} condôminos, ${summary.units} unidades, ${summary.garages} garagens`;
}

async function refreshUnits() {
  const units = await api.get('/api/units');
  const unitList = document.querySelector('#unitList');
  const unitSelect = document.querySelector('#residentUnitSelect');

  unitSelect.innerHTML = ['<option value="">Selecione a unidade</option>']
    .concat(units.map((unit) => `<option value="${unit.id}">${unit.number}${unit.block ? ` - bloco ${unit.block}` : ''}</option>`))
    .join('');

  renderList(
    unitList,
    units,
    (unit) => `<div class="list-item"><strong>${unit.number}</strong><span>${unit.block || 'Sem bloco'}</span></div>`
  );
}

async function refreshResidents() {
  const residents = await api.get('/api/residents');
  const residentList = document.querySelector('#residentList');

  renderList(
    residentList,
    residents,
    (resident) => `<div class="list-item"><strong>${resident.name}</strong><span>${resident.unit_number || 'Sem unidade'} · ${resident.garage_mode}</span></div>`
  );
}

async function refreshGarages() {
  const garages = await api.get('/api/garages');
  const garageList = document.querySelector('#garageList');
  const garageSelect = document.querySelector('#garageSelect');

  garageSelect.innerHTML = ['<option value="">Selecione a garagem</option>']
    .concat(garages.map((garage) => `<option value="${garage.id}">${garage.code} - ${garage.description || ''}</option>`))
    .join('');

  renderList(
    garageList,
    garages,
    (garage) => {
      const status = garage.resident_name
        ? `${garage.resident_name} · ${garage.method}`
        : garage.available_for_draw
          ? 'Disponível para sorteio'
          : 'Fixa / reservada';
      return `<div class="list-item"><strong>${garage.code}</strong><span>${garage.description || 'Sem descrição'} · ${status}</span></div>`;
    }
  );
}

async function refreshAssignments() {
  const assignments = await api.get('/api/garage-assignments');
  const assignmentList = document.querySelector('#assignmentList');

  renderList(
    assignmentList,
    assignments,
    (assignment) => `<div class="list-item"><strong>${assignment.resident_name}</strong><span>${assignment.garage_code} · ${assignment.method}</span></div>`,
    'Nenhuma garagem atribuída ainda.'
  );
}

async function refreshKitchenItems() {
  const items = await api.get('/api/kitchen-items');
  const itemList = document.querySelector('#itemList');

  renderList(
    itemList,
    items,
    (item) => `<div class="list-item"><strong>${item.name}</strong><span>${item.quantity} unidade(s) · ${item.location || 'Sem local'}</span></div>`
  );
}

async function refreshMessages() {
  const messages = await api.get('/api/messages');
  const messageList = document.querySelector('#messageList');

  renderList(
    messageList,
    messages,
    (message) => `<div class="message-card"><strong>${message.resident_name}</strong><p>${message.message}</p><span>${new Date(message.created_at).toLocaleString('pt-BR')}</span></div>`
  );
}

function setGarageModeVisibility() {
  const selectedMode = document.querySelector('#garageModeSelect').value;
  const garageSelect = document.querySelector('#garageSelect');
  garageSelect.disabled = selectedMode === 'draw';
}

async function loadAll() {
  await Promise.all([
    refreshSummary(),
    refreshUnits(),
    refreshResidents(),
    refreshGarages(),
    refreshAssignments(),
    refreshKitchenItems(),
    refreshMessages(),
  ]);
  setGarageModeVisibility();
}

document.querySelector('#unitForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  await api.post('/api/units', formDataToObject(event.currentTarget));
  event.currentTarget.reset();
  await loadAll();
});

document.querySelector('#residentForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = formDataToObject(event.currentTarget);
  if (!formData.unit_id) {
    delete formData.unit_id;
  }
  if (!formData.garage_id) {
    delete formData.garage_id;
  }
  await api.post('/api/residents', formData);
  event.currentTarget.reset();
  await loadAll();
});

document.querySelector('#garageForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = formDataToObject(event.currentTarget);
  formData.available_for_draw = event.currentTarget.available_for_draw.checked ? 1 : 0;
  await api.post('/api/garages', formData);
  event.currentTarget.reset();
  event.currentTarget.available_for_draw.checked = true;
  await loadAll();
});

document.querySelector('#itemForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  await api.post('/api/kitchen-items', formDataToObject(event.currentTarget));
  event.currentTarget.reset();
  await loadAll();
});

document.querySelector('#messageForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  await api.post('/api/messages', formDataToObject(event.currentTarget));
  event.currentTarget.reset();
  await refreshMessages();
});

document.querySelector('#reservationForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const params = new URLSearchParams(new FormData(event.currentTarget));
  window.open(`/api/documents/party-hall-reservation?${params.toString()}`, '_blank', 'noreferrer');
});

document.querySelector('#drawGaragesButton').addEventListener('click', async () => {
  await api.post('/api/garage-draw', {});
  await loadAll();
});

document.querySelector('#garageModeSelect').addEventListener('change', setGarageModeVisibility);

loadAll().catch((error) => {
  document.querySelector('#summaryCard strong').textContent = `Erro ao carregar dados: ${error.message}`;
});