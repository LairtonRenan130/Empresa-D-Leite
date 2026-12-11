// D'Leite — script único: Supabase, máscaras, aviso (toast), cadastro, pedidos e "Sua conta".

// ===== Supabase =====
const $ = (s, r = document) => r.querySelector(s);
const SUPABASE_URL = "https://nhrbsqtbvszzvapnnzws.supabase.co";
const SUPABASE_KEY = "sb_publishable_Clqs6_uI7PZNXuOU8ERBXA_B_dh5yKV";

// mesmas regras da loja (index.html) para quando o cliente altera um pedido
const PEDIDO_MIN_G = 100;
const PASSO_G = 50;
const PAGAMENTOS = ["Pix", "Cartão de crédito", "Cartão de débito", "Transferência bancária", "Boleto", "Dinheiro"];

const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
const reais = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function escapar(texto) {
  const d = document.createElement("div");
  d.textContent = texto ?? "";
  return d.innerHTML;
}

// Chamada à API REST do Supabase. Retorna o JSON ou lança Error (com .campos).
async function chamar(metodo, caminho, corpo, prefer) {
  const headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  const resp = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: metodo,
    headers,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try { dados = await resp.json(); } catch (e) {}
  if (!resp.ok) {
    const erro = new Error((dados && dados.message) || "Erro inesperado.");
    erro.campos = {};
    if (dados && dados.message === "telefone_nao_cadastrado") {
      erro.message = "Esse telefone ainda não tem cadastro. Faça o cadastro primeiro.";
      erro.campos = { telefone: "Telefone não cadastrado." };
    } else if (dados && dados.code === "23505") {
      const detalhe = `${dados.message} ${dados.details || ""}`;
      if (detalhe.includes("telefone")) {
        erro.message = "Este telefone já está cadastrado. Entre em Sua conta.";
        erro.campos = { telefone: "Telefone já cadastrado." };
      } else {
        erro.message = "Este e-mail já está cadastrado.";
        erro.campos = { email: "E-mail já cadastrado." };
      }
    }
    throw erro;
  }
  return dados;
}

const rpc = (nome, args) => chamar("POST", `rpc/${nome}`, args);

// Padroniza os dados do cadastro (só dígitos em telefone/CEP, e-mail opcional).
function normalizar(d) {
  return {
    nome: d.nome.trim(),
    telefone: soDigitos(d.telefone),
    email: d.email.trim().toLowerCase() || null,
    cep: soDigitos(d.cep),
    cidade: d.cidade.trim(),
    estado: d.estado.trim().toUpperCase(),
  };
}

const API = {
  // cadastro novo
  inserir: (dados) => chamar("POST", "clientes", normalizar(dados), "return=minimal"),

  // confere se o telefone tem cadastro (devolve o cliente)
  buscarCliente: async (telefone) => {
    const r = await rpc("buscar_cliente", { p_telefone: soDigitos(telefone) });
    if (!r.length) {
      const erro = new Error("Nenhum cadastro encontrado com esse telefone.");
      erro.campos = { telefone: "Telefone não cadastrado." };
      throw erro;
    }
    return r[0];
  },

  // pedidos: o cliente só enxerga e mexe nos pedidos do próprio telefone
  criarPedido: (telefone, itens, total, pagamento, obs) =>
    rpc("criar_pedido", {
      p_telefone: soDigitos(telefone), p_itens: itens, p_total: total,
      p_pagamento: pagamento, p_obs: obs || null,
    }),
  listarPedidos: (telefone) => rpc("listar_pedidos", { p_telefone: soDigitos(telefone) }),
  alterarPedido: async (id, telefone, itens, total, pagamento, obs) => {
    const r = await rpc("alterar_pedido", {
      p_id: id, p_telefone: soDigitos(telefone), p_itens: itens, p_total: total,
      p_pagamento: pagamento, p_obs: obs || null,
    });
    if (!r.length) throw new Error("Este pedido não pode mais ser alterado.");
    return r[0];
  },
  cancelarPedido: async (id, telefone) => {
    const r = await rpc("cancelar_pedido", { p_id: id, p_telefone: soDigitos(telefone) });
    if (!r.length) throw new Error("Este pedido não pode mais ser cancelado.");
    return r[0];
  },
};

// ===== Aviso (toast) e máscaras =====
let _timer;
function aviso(texto, tipo = "") {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.className = "toast " + tipo;
  t.textContent = texto;
  requestAnimationFrame(() => t.classList.add("on"));
  clearTimeout(_timer);
  _timer = setTimeout(() => t.classList.remove("on"), 3000);
}

const Mask = {
  tel(v) {
    v = soDigitos(v).slice(0, 11);
    if (v.length > 6) return `(${v.slice(0, 2)}) ${v.slice(2, v.length - 4)}-${v.slice(-4)}`;
    if (v.length > 2) return `(${v.slice(0, 2)}) ${v.slice(2)}`;
    return v;
  },
  cep(v) {
    v = soDigitos(v).slice(0, 8);
    return v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v;
  },
};

function limparErros(form) {
  form.querySelectorAll(".invalido").forEach((el) => el.classList.remove("invalido"));
  form.querySelectorAll(".msg-erro").forEach((el) => (el.textContent = ""));
}

function mostrarErros(form, campos) {
  Object.entries(campos).forEach(([nome, msg]) => {
    const el = form.elements[nome];
    if (el) el.classList.add("invalido");
    const span = form.querySelector(`[data-erro="${nome}"]`);
    if (span) span.textContent = msg;
  });
}

// ===== Tela de cadastro (novo cliente) =====
function iniciarCadastro() {
  const form = $("#form");
  if (!form) return; // não está na página de cadastro

  const btn = $("#salvar");
  const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
  UFS.forEach((uf) => form.estado.add(new Option(uf, uf)));

  form.telefone.addEventListener("input", (e) => (e.target.value = Mask.tel(e.target.value)));
  form.cep.addEventListener("input", (e) => {
    e.target.value = Mask.cep(e.target.value);
    const n = soDigitos(e.target.value);
    if (n.length === 8) buscarCep(n);
  });

  // preenche cidade/UF pelo CEP (ViaCEP). Se falhar, o usuário digita.
  function buscarCep(cep) {
    fetch(`https://viacep.com.br/ws/${cep}/json/`)
      .then((r) => r.json())
      .then((d) => {
        if (d && !d.erro) { form.cidade.value = d.localidade || ""; form.estado.value = d.uf || ""; }
      })
      .catch(() => {});
  }

  // validação no navegador (o banco também tem regras)
  function validar(d) {
    const e = {};
    const t = soDigitos(d.telefone);
    if (t.length < 10 || t.length > 11) e.telefone = "Telefone com DDD (10 ou 11 dígitos).";
    if (d.nome.trim().length < 3) e.nome = "Informe o nome completo.";
    if (d.email.trim() && !/^\S+@\S+\.\S+$/.test(d.email.trim())) e.email = "E-mail inválido.";
    if (soDigitos(d.cep).length !== 8) e.cep = "CEP deve ter 8 dígitos.";
    if (!d.cidade.trim()) e.cidade = "Informe a cidade.";
    if (!d.estado) e.estado = "Escolha o estado.";
    return e;
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    limparErros(form);
    const dados = {
      nome: form.nome.value, telefone: form.telefone.value, email: form.email.value,
      cep: form.cep.value, cidade: form.cidade.value, estado: form.estado.value,
    };
    const erros = validar(dados);
    if (Object.keys(erros).length) { mostrarErros(form, erros); aviso("Confira os campos.", "erro"); return; }

    btn.disabled = true;
    const textoOriginal = btn.textContent;
    btn.textContent = "Salvando...";
    try {
      await API.inserir(dados);
      aviso("Cadastro feito! Já pode fazer o seu pedido.", "ok");
      form.reset();
    } catch (err) {
      mostrarErros(form, err.campos || {});
      aviso(err.message, "erro");
    } finally {
      btn.disabled = false;
      btn.textContent = textoOriginal;
    }
  });
}

// ===== Tela "Sua conta": entra com o telefone, vê e altera os próprios pedidos =====
function iniciarConta() {
  const formEntrar = $("#form-entrar");
  const area = $("#area-pedidos");
  if (!formEntrar || !area) return; // não está na página Sua conta

  const box = $("#pedidos");
  const btnEntrar = $("#entrar");
  const STATUS = { pendente: "Pendente", confirmado: "Confirmado", cancelado: "Cancelado" };
  let telefone = null;
  let pedidos = [];
  let editando = null; // { id, itens: [...] } enquanto um pedido está em edição

  formEntrar.telefone.addEventListener("input", (e) => (e.target.value = Mask.tel(e.target.value)));

  const somaItens = (itens) => Math.round(itens.reduce((s, i) => s + i.g * i.preco, 0) * 100) / 100;

  function desenharPedido(p) {
    const status = `<span class="status ${p.status}">${STATUS[p.status] || escapar(p.status)}</span>`;
    const data = new Date(p.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    const topo = `<div class="pedido-topo"><strong>Pedido nº ${p.id}</strong>${status}</div><small>${escapar(data)}</small>`;

    if (editando && editando.id === p.id) {
      const itens = editando.itens.map((i, n) => `
        <div class="edit-item">
          <span>${escapar(i.nome)}</span>
          <input type="number" min="${PEDIDO_MIN_G}" step="${PASSO_G}" value="${i.g}" data-g="${n}" aria-label="Gramas">
          <em>g</em>
          <button type="button" data-acao="remover" data-n="${n}">remover</button>
        </div>`).join("");
      const opcoes = [...new Set([...PAGAMENTOS, p.pagamento])]
        .map((f) => `<option${f === p.pagamento ? " selected" : ""}>${escapar(f)}</option>`).join("");
      return `
        <article class="pedido" data-id="${p.id}">${topo}
          <div class="pedido-itens">${itens}</div>
          <div class="pedido-total"><span>Total</span><strong class="total-edit">${reais(somaItens(editando.itens))}</strong></div>
          <label for="pg-${p.id}">Forma de pagamento</label>
          <select id="pg-${p.id}" data-campo="pagamento">${opcoes}</select>
          <label for="ob-${p.id}">Observações</label>
          <textarea id="ob-${p.id}" rows="2" data-campo="obs">${escapar(p.obs || "")}</textarea>
          <div class="pedido-acoes">
            <button class="btn sm" type="button" data-acao="salvar">Salvar alterações</button>
            <button class="btn sm ghost" type="button" data-acao="descartar">Descartar</button>
          </div>
        </article>`;
    }

    const itens = p.itens.map((i) =>
      `<li><span>${escapar(i.nome)} — ${i.g} g</span><span>${reais(i.g * i.preco)}</span></li>`).join("");
    const acoes = p.status === "pendente"
      ? `<button class="btn sm" type="button" data-acao="editar">Alterar pedido</button>
         <button class="btn sm perigo" type="button" data-acao="cancelar">Cancelar pedido</button>`
      : `<small>${p.status === "cancelado" ? "Pedido cancelado." : "Para mudar este pedido, fale com a loja."}</small>`;
    return `
      <article class="pedido" data-id="${p.id}">${topo}
        <ul class="pedido-itens">${itens}</ul>
        <div class="pedido-total"><span>Total</span><strong>${reais(p.total)}</strong></div>
        <p class="pedido-info">Pagamento: ${escapar(p.pagamento)}</p>
        ${p.obs ? `<p class="pedido-info">Obs.: ${escapar(p.obs)}</p>` : ""}
        <div class="pedido-acoes">${acoes}</div>
      </article>`;
  }

  function desenhar() {
    box.innerHTML = pedidos.length
      ? pedidos.map(desenharPedido).join("")
      : `<div class="vazio">Você ainda não fez nenhum pedido. <a href="index.html#produtos" style="text-decoration:underline">Ver os doces</a></div>`;
  }

  async function carregar() {
    pedidos = await API.listarPedidos(telefone);
    editando = null;
    desenhar();
  }

  function mostrarLogin() {
    telefone = null; pedidos = []; editando = null;
    area.hidden = true;
    formEntrar.hidden = false;
    formEntrar.reset();
    formEntrar.telefone.focus();
  }

  // ENTRAR só com o telefone
  formEntrar.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    limparErros(formEntrar);
    const tel = soDigitos(formEntrar.telefone.value);
    if (tel.length < 10 || tel.length > 11) {
      mostrarErros(formEntrar, { telefone: "Telefone com DDD (10 ou 11 dígitos)." });
      return;
    }
    btnEntrar.disabled = true;
    try {
      const cliente = await API.buscarCliente(tel);
      telefone = cliente.telefone;
      await carregar();
      $("#ola").textContent = `Olá, ${cliente.nome.trim().split(" ")[0]}! Estes são os seus pedidos.`;
      formEntrar.hidden = true;
      area.hidden = false;
    } catch (err) {
      mostrarErros(formEntrar, err.campos || {});
      aviso(err.message, "erro");
    } finally {
      btnEntrar.disabled = false;
    }
  });

  // lê o que está na tela de um pedido em edição
  function lerEdicao(card) {
    const itens = editando.itens.map((i, n) => {
      const campo = card.querySelector(`[data-g="${n}"]`);
      return { ...i, g: parseInt(campo.value, 10) || 0 };
    });
    return {
      itens,
      pagamento: card.querySelector('[data-campo="pagamento"]').value,
      obs: card.querySelector('[data-campo="obs"]').value.trim(),
    };
  }

  // atualiza o total enquanto a pessoa digita as gramas
  box.addEventListener("input", (e) => {
    if (!e.target.matches("[data-g]") || !editando) return;
    const card = e.target.closest(".pedido");
    card.querySelector(".total-edit").textContent = reais(somaItens(lerEdicao(card).itens));
  });

  box.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const card = b.closest(".pedido");
    const id = Number(card.dataset.id);
    const p = pedidos.find((x) => x.id === id);

    try {
      switch (b.dataset.acao) {
        case "editar":
          editando = { id, itens: p.itens.map((i) => ({ ...i })) };
          desenhar();
          break;
        case "descartar":
          editando = null;
          desenhar();
          break;
        case "remover": {
          const dados = lerEdicao(card);
          dados.itens.splice(Number(b.dataset.n), 1);
          editando.itens = dados.itens;
          p.pagamento = dados.pagamento; p.obs = dados.obs; // mantém o que já foi digitado
          desenhar();
          break;
        }
        case "salvar": {
          const dados = lerEdicao(card);
          if (!dados.itens.length) { aviso("O pedido precisa ter ao menos um item. Use Cancelar pedido.", "erro"); return; }
          if (dados.itens.some((i) => i.g < PEDIDO_MIN_G)) { aviso(`Mínimo de ${PEDIDO_MIN_G} g por doce.`, "erro"); return; }
          b.disabled = true;
          const novo = await API.alterarPedido(id, telefone, dados.itens, somaItens(dados.itens), dados.pagamento, dados.obs);
          pedidos[pedidos.findIndex((x) => x.id === id)] = novo;
          editando = null;
          desenhar();
          aviso("Pedido alterado com sucesso!", "ok");
          break;
        }
        case "cancelar":
          if (!confirm("Cancelar este pedido?")) return;
          pedidos[pedidos.findIndex((x) => x.id === id)] = await API.cancelarPedido(id, telefone);
          desenhar();
          aviso("Pedido cancelado.", "ok");
          break;
      }
    } catch (err) {
      aviso(err.message, "erro");
      if (b.dataset.acao === "salvar" || b.dataset.acao === "cancelar") carregar().catch(() => {});
    }
  });

  $("#sair").addEventListener("click", mostrarLogin);
}

// ===== Inicialização: cada tela só liga o que existe nela =====
iniciarCadastro();
iniciarConta();
