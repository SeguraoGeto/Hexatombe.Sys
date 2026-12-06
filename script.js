// ==========================================
// CONEXAO COM SUPABASE
// ==========================================

const SUPABASE_URL = "https://lhgdiqdytxzkllppuato.supabase.co";

// COLE AQUI SUA CHAVE PUBLISHABLE ATUAL
const SUPABASE_KEY = "sb_publishable_SHRUAEZO1KDw3he0pXNAbA_DaStcC1u";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

async function desconectarUsuario() {
    try {
        if (typeof supabaseClient !== "undefined" && supabaseClient?.auth) {
            await supabaseClient.auth.signOut();
        }
    } catch (err) {
        console.error("ERRO AO DESCONECTAR:", err);
    }

    localStorage.clear();
    sessionStorage.clear();
    location.reload();
}

// ==========================================
// VARIAVEIS
// ==========================================

let diaAtual = 1;
let equipesAtivas = 6;
let ritualAtivo = true;

let bases = {};
let baseSelecionada = "santuario";

let perfilAtual = null;
let usuarioAtualId = null;
let modoRecuperacao = false;

let participanteAtual = null;
let participanteEvolucaoAtual = null;
let participantesCarregados = [];

let confrontoAtual = null;

let melhoriasCatalogo = [];
let solicitacoesMelhorias = [];

const BUCKET_PARTICIPANTES = "participantes";

const NOMES_EQUIPES = {
    santuario: "PECAMINOSOS",
    fazenda: "AÇOUGUEIROS",
    circo: "EMBARALHADOS",
    torre: "CRUZADOS",
    acampamento: "PERDIDOS",
    mansao: "MANSÃO"
};

// ==========================================
// RECUPERACAO DE SENHA
// ==========================================

supabaseClient.auth.onAuthStateChange(function(event) {
    if (event === "PASSWORD_RECOVERY") {
        modoRecuperacao = true;

        document.getElementById("login-screen").hidden = false;
        document.querySelector(".app").hidden = true;

        document.getElementById("login-form-container").hidden = true;
        document.getElementById("recovery-form-container").hidden = false;
    }
});

// ==========================================
// LOGIN
// ==========================================

function mostrarErroLogin(mensagem) {
    document.getElementById("login-erro").textContent = mensagem;
}

async function fazerLogin(event) {
    event.preventDefault();

    mostrarErroLogin("AUTENTICANDO...");

    const email = document.getElementById("login-email").value;
    const senha = document.getElementById("login-senha").value;

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: email,
        password: senha
    });

    if (error) {
        mostrarErroLogin("FALHA NA AUTENTICACAO. VERIFIQUE SEUS DADOS.");
        return;
    }

    await iniciarSistema(data.user);
}

// ==========================================
// ALTERAR SENHA
// ==========================================

async function salvarNovaSenha(event) {
    event.preventDefault();

    const senha = document.getElementById("nova-senha").value;
    const confirmacao = document.getElementById("confirmar-senha").value;
    const mensagem = document.getElementById("recovery-erro");

    if (senha !== confirmacao) {
        mensagem.textContent = "AS SENHAS NAO SAO IGUAIS.";
        return;
    }

    mensagem.textContent = "SALVANDO NOVA SENHA...";

    const { error } = await supabaseClient.auth.updateUser({
        password: senha
    });

    if (error) {
        mensagem.textContent = "ERRO: " + error.message;
        return;
    }

    await supabaseClient.auth.signOut();

    document.getElementById("recovery-form-container").hidden = true;
    document.getElementById("login-form-container").hidden = false;

    document.getElementById("nova-senha").value = "";
    document.getElementById("confirmar-senha").value = "";

    mostrarErroLogin("SENHA ALTERADA! FACA LOGIN COM A NOVA SENHA.");
}

// ==========================================
// INICIAR SISTEMA
// ==========================================

async function iniciarSistema(user) {
    usuarioAtualId = user.id;

    const { data: perfil, error } = await supabaseClient
        .from("profiles")
        .select("role, base_id")
        .eq("user_id", user.id)
        .single();

    if (error || !perfil) {
        console.error("ERRO DO PERFIL:", error);

        await supabaseClient.auth.signOut();

        document.getElementById("login-screen").hidden = false;
        document.querySelector(".app").hidden = true;

        mostrarErroLogin(
            "ERRO: " + (error?.message || "PERFIL NAO ENCONTRADO")
        );

        return;
    }

    perfilAtual = perfil;

    document.getElementById("login-screen").hidden = true;
    document.querySelector(".app").hidden = false;

    await configurarInterface();
    await carregarBases();
}

// ==========================================
// CONFIGURAR INTERFACE
// ==========================================

async function configurarInterface() {
    const links = document.querySelectorAll(".sidebar nav a");
    const seletor = document.querySelector(".base-selector");
    const botoes = document.querySelectorAll(".base-card button");

    if (perfilAtual.role === "player") {
        if (seletor) seletor.hidden = true;

        botoes.forEach(function(botao) {
            botao.hidden = true;
        });

links.forEach(function(link, indice) {
            link.hidden = indice !== 0 && indice !== 1;
        });

        mostrarPagina("bases", links[1]);

    } 
    else {
        if (seletor) seletor.hidden = false;

        botoes.forEach(function(botao) {
            botao.hidden = false;
        });

        links.forEach(function(link) {
            link.hidden = false;
        });

        mostrarPagina("inicio", links[0]);
    }
}

// ==========================================
// BASES
// ==========================================

async function carregarBases() {
    const { data, error } = await supabaseClient
        .from("bases")
        .select("id, equipe, local, aguas, comidas, sucata");

    if (error) {
        alert("ERRO AO CARREGAR AS BASES.");
        console.error(error);
        return;
    }

    bases = {};

    data.forEach(function(base) {
        bases[base.id] = base;
    });

    if (perfilAtual.role === "master") {
        if (!bases[baseSelecionada]) {
            baseSelecionada = Object.keys(bases)[0];
        }
    } else {
        baseSelecionada = perfilAtual.base_id;

        if (!bases[baseSelecionada]) {
            alert("BASE NAO ENCONTRADA OU SEM PERMISSAO.");
            return;
        }
    }

    const seletor = document.getElementById("seletor-base");

    if (seletor) {
        seletor.value = baseSelecionada;
    }

    atualizarPainelBase();

    // ATUALIZA O PAINEL DE MELHORIAS DA MANSÃO
    await carregarPainelMelhorias();
}

function atualizarPainelBase() {
    const base = bases[baseSelecionada];

    if (!base) return;

    document.getElementById("base-aguas").textContent = base.aguas;
    document.getElementById("base-comidas").textContent = base.comidas;
    document.getElementById("base-sucata").textContent = base.sucata;

    document.getElementById("nome-base").textContent =
        base.local.toUpperCase();
}


function selecionarBase(nomeBase) {
    if (!perfilAtual || perfilAtual.role !== "master") return;
    if (!bases[nomeBase]) return;

    baseSelecionada = nomeBase;

    atualizarPainelBase();

    // Atualiza o painel de melhorias.
    // Ele só aparece quando a base selecionada é a Mansão.
    carregarPainelMelhorias();
}

async function alterarRecurso(nomeBase, recurso, quantidade) {
    if (perfilAtual.role !== "master") {
        alert("ACESSO NEGADO.");
        return;
    }

    const recursosPermitidos = ["aguas", "comidas", "sucata"];

    if (!recursosPermitidos.includes(recurso)) return;

    const base = bases[nomeBase];

    if (!base) return;

    const novoValor = base[recurso] + quantidade;

    if (novoValor < 0) {
        alert("RECURSO INSUFICIENTE.");
        return;
    }

    const { data, error } = await supabaseClient
        .from("bases")
        .update({ [recurso]: novoValor })
        .eq("id", nomeBase)
        .select()
        .single();

    if (error) {
        alert("ERRO AO SALVAR RECURSO.");
        console.error(error);
        return;
    }

    bases[nomeBase] = data;

    atualizarPainelBase();
}

function alterarRecursoSelecionado(recurso, quantidade) {
    alterarRecurso(baseSelecionada, recurso, quantidade);
}

// ==========================================
// NAVEGACAO
// ==========================================

    function mostrarPagina(pagina, link) {
        if (!perfilAtual) return;

if (perfilAtual.role === "player" && pagina !== "inicio" && pagina !== "bases") {
    return;
}

        const paginas = [
            "inicio",
            "bases",
            "participantes",
            "arena",
            "historico"
        ];

        paginas.forEach(function(nome) {
            const elemento = document.getElementById("pagina-" + nome);

            if (elemento) {
                elemento.hidden = nome !== pagina;
            }
        });

        document.querySelectorAll(".sidebar nav a").forEach(function(item) {
            item.classList.remove("active");
        });

        if (link) {
            link.classList.add("active");
        }

    if (pagina === "inicio") carregarEstadoCampanha();
    if (pagina === "participantes") carregarParticipantes();
    if (pagina === "arena") carregarDadosArena();
    if (pagina === "historico") carregarHistorico();
    }

// ==========================================
// RESTAURAR SESSAO
// ==========================================

async function verificarSessao() {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
        console.error(error);
        return;
    }

    if (data.session && !modoRecuperacao) {
        await iniciarSistema(data.session.user);
    }
}

// ==========================================
// CADASTRO DE PARTICIPANTES
// ==========================================

function abrirFormularioParticipante() {
    document.getElementById("formulario-participante").hidden = false;
    alternarTipoCadastro();
}

function fecharFormularioParticipante() {
    document.getElementById("formulario-participante").hidden = true;
}

function alternarTipoCadastro() {
    const tipo = document.getElementById("npc-tipo").value;

    const camposNPC = document.getElementById("campos-npc");
    const avisoPlayer = document.getElementById("aviso-player");

    camposNPC.hidden = tipo === "PLAYER";
    avisoPlayer.hidden = tipo !== "PLAYER";
}

async function salvarParticipante(event) {
    event.preventDefault();

    if (!perfilAtual || perfilAtual.role !== "master") {
        alert("ACESSO NEGADO.");
        return;
    }

    const nome = document.getElementById("npc-nome").value.trim();
    const tipo = document.getElementById("npc-tipo").value;

    if (!nome) {
        alert("INFORME O NOME.");
        return;
    }

    const participante = {
        nome: nome,
        tipo: tipo,

        equipe: tipo === "PLAYER"
            ? "mansao"
            : document.getElementById("npc-equipe").value,

        trilha: tipo === "PLAYER"
            ? ""
            : document.getElementById("npc-trilha").value.trim(),

        nex: tipo === "PLAYER"
            ? 0
            : Number(document.getElementById("npc-nex").value)
    };

    const botao = document.querySelector(
        "#form-participante button[type='submit']"
    );

    botao.disabled = true;
    botao.textContent = "SALVANDO...";

    const { error } = await supabaseClient
        .from("participantes")
        .insert(participante);

    botao.disabled = false;
    botao.textContent = "SALVAR PARTICIPANTE";

    if (error) {
        console.error(error);
        alert("ERRO AO SALVAR: " + error.message);
        return;
    }

    document.getElementById("form-participante").reset();

    alternarTipoCadastro();
    fecharFormularioParticipante();

    await carregarParticipantes();

    alert("PARTICIPANTE REGISTRADO COM SUCESSO!");
}

// ==========================================
// CARREGAR PARTICIPANTES
// ==========================================

async function carregarParticipantes() {
    const lista = document.getElementById("lista-participantes");

    const { data, error } = await supabaseClient
        .from("participantes")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        console.error(error);
        lista.textContent = "ERRO AO CARREGAR PARTICIPANTES.";
        return;
    }

    participantesCarregados = data || [];

    filtrarParticipantes();
}

// ==========================================
// FILTRAR E MOSTRAR PARTICIPANTES
// ==========================================

function filtrarParticipantes() {
    const lista = document.getElementById("lista-participantes");

    const busca = document
        .getElementById("buscar-participante")
        .value
        .toLowerCase();

    const equipeSelecionada =
        document.getElementById("filtro-equipe").value;

    const tipoSelecionado =
        document.getElementById("filtro-tipo").value;

    lista.innerHTML = "";

    const filtrados = participantesCarregados.filter(function(p) {
        const nomeCombina = p.nome.toLowerCase().includes(busca);

        const equipeCombina =
            equipeSelecionada === "todas" ||
            p.equipe === equipeSelecionada;

        const tipoCombina =
            tipoSelecionado === "todos" ||
            (p.tipo || "NPC") === tipoSelecionado;

        return nomeCombina && equipeCombina && tipoCombina;
    });

    if (filtrados.length === 0) {
        lista.innerHTML = `
            <div class="participantes-vazio">
                <h3>NENHUM PARTICIPANTE ENCONTRADO</h3>
                <p>VERIFIQUE OS FILTROS OU REGISTRE UM NOVO PARTICIPANTE.</p>
            </div>
        `;

        return;
    }

    filtrados.forEach(function(participante) {
        const card = document.createElement("div");
        card.className = "participante-card";

        const nome = document.createElement("h3");
        nome.textContent = participante.nome;

        const tipo = document.createElement("p");
        tipo.textContent = "TIPO: " +
            ((participante.tipo || "NPC") === "PLAYER"
                ? "PLAYER"
                : "NPC");

        card.append(nome, tipo);

        if ((participante.tipo || "NPC") === "NPC") {
            const equipe = document.createElement("p");

            equipe.textContent = "EQUIPE: " +
                (NOMES_EQUIPES[participante.equipe] ||
                    participante.equipe);

            const trilha = document.createElement("p");

            trilha.textContent = "TRILHA: " +
                (participante.trilha || "NÃO DEFINIDA");

            const nex = document.createElement("p");

            nex.textContent = "NEX: " +
                (participante.nex || 0) + "%";

            card.append(equipe, trilha, nex);

            const abrirFicha = document.createElement("button");

            abrirFicha.textContent = "ABRIR FICHA";

            abrirFicha.onclick = function() {
                abrirFichaParticipante(participante);
            };

            card.appendChild(abrirFicha);

        } else {
            card.classList.add("card-player");

            const aviso = document.createElement("p");

            aviso.textContent =
                "PERSONAGEM DE JOGADOR // CADASTRO SIMPLIFICADO";

            card.appendChild(aviso);
        }

        const botaoEvolucao = document.createElement("button");

        botaoEvolucao.textContent = "EVOLUÇÃO";
        botaoEvolucao.className = "botao-evolucao";

        botaoEvolucao.onclick = function() {
            abrirPainelEvolucao(participante);
        };

        card.appendChild(botaoEvolucao);

        lista.appendChild(card);
    });
}

// ==========================================
// ABRIR FICHA NPC
// ==========================================

async function abrirFichaParticipante(participante) {
    if ((participante.tipo || "NPC") === "PLAYER") return;

    participanteAtual = participante;

    document.querySelector(".participantes-header").hidden = true;
    document.querySelector(".participantes-filtros").hidden = true;

    document.getElementById("lista-participantes").hidden = true;
    document.getElementById("formulario-participante").hidden = true;
    document.getElementById("painel-evolucao").hidden = true;

    document.getElementById("ficha-participante").hidden = false;

    document.getElementById("ficha-nome").textContent =
        participante.nome;

    document.getElementById("ficha-equipe").textContent =
        NOMES_EQUIPES[participante.equipe] || participante.equipe;

    document.getElementById("editar-nome").value =
        participante.nome || "";

    document.getElementById("editar-equipe").value =
        participante.equipe || "santuario";

    document.getElementById("editar-trilha").value =
        participante.trilha || "";

    document.getElementById("editar-nex").value =
        participante.nex ?? 0;

    document.getElementById("editar-pv").value =
        participante.pv ?? 0;

    document.getElementById("editar-pe").value =
        participante.pe ?? 0;

    document.getElementById("editar-san").value =
        participante.san ?? 0;

    const atributos = participante.atributos || {};

    document.getElementById("atributo-agi").value =
        atributos.agi ?? 1;

    document.getElementById("atributo-for").value =
        atributos.for ?? 1;

    document.getElementById("atributo-int").value =
        atributos.int ?? 1;

    document.getElementById("atributo-pre").value =
        atributos.pre ?? 1;

    document.getElementById("atributo-vig").value =
        atributos.vig ?? 1;

    document.getElementById("campo-pericias").value =
        (participante.pericias || []).join("\n");

    document.getElementById("campo-habilidades").value =
        (participante.habilidades || []).join("\n");

    document.getElementById("campo-rituais").value =
        (participante.rituais || []).join("\n");

    document.getElementById("campo-anotacoes").value =
        participante.anotacoes || "";

    const combate = participante.combate || {};

    document.getElementById("combate-defesa").value =
        combate.defesa ?? 0;

    document.getElementById("combate-ataques").value =
        combate.ataques || "";

    document.getElementById("combate-resistencias").value =
        combate.resistencias || "";

    document.getElementById("combate-vulnerabilidades").value =
        combate.vulnerabilidades || "";

    document.getElementById("descricao-aparencia").value =
        participante.aparencia_descricao || "";

    document.getElementById("imagem-aparencia").value = "";

    const preview = document.getElementById("preview-aparencia");

    preview.hidden = true;
    preview.removeAttribute("src");

    if (participante.imagem_url) {
        const { data, error } = await supabaseClient.storage
            .from(BUCKET_PARTICIPANTES)
            .createSignedUrl(participante.imagem_url, 3600);

        if (error) {
            console.error("ERRO AO CARREGAR IMAGEM:", error);
        } else {
            preview.src = data.signedUrl;
            preview.hidden = false;
        }
    }

    trocarAbaFicha(
        "dados",
        document.querySelector(".aba-ficha")
    );
}

// ==========================================
// PREVIEW DA IMAGEM
// ==========================================

document
    .getElementById("imagem-aparencia")
    .addEventListener("change", function() {

        const arquivo = this.files[0];

        const preview =
            document.getElementById("preview-aparencia");

        if (!arquivo) return;

        if (!arquivo.type.startsWith("image/")) {
            alert("SELECIONE UM ARQUIVO DE IMAGEM.");
            this.value = "";
            return;
        }

        if (arquivo.size > 5 * 1024 * 1024) {
            alert("A IMAGEM DEVE TER NO MÁXIMO 5 MB.");
            this.value = "";
            return;
        }

        preview.src = URL.createObjectURL(arquivo);
        preview.hidden = false;
    });

// ==========================================
// FECHAR FICHA
// ==========================================

function fecharFichaParticipante() {
    document.getElementById("ficha-participante").hidden = true;

    document.querySelector(".participantes-header").hidden = false;
    document.querySelector(".participantes-filtros").hidden = false;

    document.getElementById("lista-participantes").hidden = false;

    participanteAtual = null;
}

// ==========================================
// SALVAR FICHA COMPLETA
// ==========================================

async function salvarFichaParticipante() {
    if (!participanteAtual ||
        !perfilAtual ||
        perfilAtual.role !== "master") {

        alert("ACESSO NEGADO.");
        return;
    }

    const botao = document.querySelector(
        "#ficha-participante .botao-salvar-ficha"
    );

    botao.disabled = true;
    botao.textContent = "SALVANDO FICHA...";

    let caminhoImagem = participanteAtual.imagem_url || null;

    try {
        const arquivo =
            document.getElementById("imagem-aparencia").files[0];

        if (arquivo) {
            const extensao = arquivo.name
                .split(".")
                .pop()
                .toLowerCase();

            const caminho =
                participanteAtual.id + "/" + Date.now() + "." + extensao;

            const { error: erroUpload } = await supabaseClient.storage
                .from(BUCKET_PARTICIPANTES)
                .upload(caminho, arquivo, {
                    cacheControl: "3600",
                    upsert: false
                });

            if (erroUpload) throw erroUpload;

            caminhoImagem = caminho;
        }

        const alteracoes = {
            nome: document.getElementById("editar-nome").value.trim(),

            equipe: document.getElementById("editar-equipe").value,

            trilha: document.getElementById("editar-trilha").value.trim(),

            nex: Number(document.getElementById("editar-nex").value),
            pv: Number(document.getElementById("editar-pv").value),
            pe: Number(document.getElementById("editar-pe").value),
            san: Number(document.getElementById("editar-san").value),

            atributos: {
                agi: Number(document.getElementById("atributo-agi").value),
                for: Number(document.getElementById("atributo-for").value),
                int: Number(document.getElementById("atributo-int").value),
                pre: Number(document.getElementById("atributo-pre").value),
                vig: Number(document.getElementById("atributo-vig").value)
            },

            pericias: document.getElementById("campo-pericias").value
                .split("\n")
                .map(x => x.trim())
                .filter(Boolean),

            habilidades: document.getElementById("campo-habilidades").value
                .split("\n")
                .map(x => x.trim())
                .filter(Boolean),

            rituais: document.getElementById("campo-rituais").value
                .split("\n")
                .map(x => x.trim())
                .filter(Boolean),

            combate: {
                defesa: Number(
                    document.getElementById("combate-defesa").value
                ),

                ataques:
                    document.getElementById("combate-ataques").value,

                resistencias:
                    document.getElementById("combate-resistencias").value,

                vulnerabilidades:
                    document.getElementById("combate-vulnerabilidades").value
            },

            aparencia_descricao:
                document.getElementById("descricao-aparencia").value,

            imagem_url: caminhoImagem,

            anotacoes:
                document.getElementById("campo-anotacoes").value
        };

        const { data, error } = await supabaseClient
            .from("participantes")
            .update(alteracoes)
            .eq("id", participanteAtual.id)
            .select()
            .single();

        if (error) throw error;

        participanteAtual = data;

        await carregarParticipantes();
        await abrirFichaParticipante(data);

        alert("FICHA COMPLETA SALVA COM SUCESSO!");

    } catch (error) {
        console.error("ERRO AO SALVAR FICHA:", error);

        alert("ERRO AO SALVAR FICHA: " + error.message);

    } finally {
        botao.disabled = false;
        botao.textContent = "SALVAR FICHA COMPLETA";
    }
}

// ==========================================
// TROCAR ABAS DA FICHA
// ==========================================

function trocarAbaFicha(aba, botao) {
    document.querySelectorAll(".conteudo-aba").forEach(function(conteudo) {
        conteudo.hidden = true;
    });

    document.querySelectorAll(".aba-ficha").forEach(function(item) {
        item.classList.remove("ativa");
    });

    const selecionada = document.getElementById("aba-" + aba);

    if (!selecionada) return;

    selecionada.hidden = false;

    if (botao) {
        botao.classList.add("ativa");
    }
}

// ==========================================
// EVOLUCAO — ABRIR PAINEL
// ==========================================

async function abrirPainelEvolucao(participante) {
    if (!perfilAtual || perfilAtual.role !== "master") {
        alert("ACESSO NEGADO.");
        return;
    }

    participanteEvolucaoAtual = participante;

    document.getElementById("ficha-participante").hidden = true;
    document.getElementById("lista-participantes").hidden = true;
    document.getElementById("formulario-participante").hidden = true;

    document.querySelector(".participantes-header").hidden = true;
    document.querySelector(".participantes-filtros").hidden = true;

    document.getElementById("painel-evolucao").hidden = false;

    document.getElementById("evolucao-nome").textContent =
        participante.nome;

    document.getElementById("evolucao-tipo").textContent =
        participante.tipo === "PLAYER"
            ? "PERSONAGEM DE JOGADOR"
            : "NPC // " +
                (NOMES_EQUIPES[participante.equipe] ||
                    participante.equipe);

    preencherCamposEvolucao(participante);

    await carregarHistoricoEvolucoes(participante.id);
}

// ==========================================
// EVOLUCAO — PREENCHER CAMPOS
// ==========================================

function preencherCamposEvolucao(participante) {
    const atributos = participante.atributos || {};

    document.getElementById("evolucao-nex").value =
        participante.nex ?? 0;

    document.getElementById("evolucao-pv").value =
        participante.pv ?? 0;

    document.getElementById("evolucao-pe").value =
        participante.pe ?? 0;

    document.getElementById("evolucao-san").value =
        participante.san ?? 0;

    document.getElementById("evolucao-agi").value =
        atributos.agi ?? 1;

    document.getElementById("evolucao-for").value =
        atributos.for ?? 1;

    document.getElementById("evolucao-int").value =
        atributos.int ?? 1;

    document.getElementById("evolucao-pre").value =
        atributos.pre ?? 1;

    document.getElementById("evolucao-vig").value =
        atributos.vig ?? 1;

    document.getElementById("evolucao-pericias").value =
        (participante.pericias || []).join("\n");

    document.getElementById("evolucao-habilidades").value =
        (participante.habilidades || []).join("\n");

    document.getElementById("evolucao-rituais").value =
        (participante.rituais || []).join("\n");

    document.getElementById("evolucao-descricao").value = "";
}

// ==========================================
// EVOLUCAO — FECHAR PAINEL
// ==========================================

function fecharPainelEvolucao() {
    document.getElementById("painel-evolucao").hidden = true;

    document.querySelector(".participantes-header").hidden = false;
    document.querySelector(".participantes-filtros").hidden = false;

    document.getElementById("lista-participantes").hidden = false;

    participanteEvolucaoAtual = null;

    carregarParticipantes();
}

// ==========================================
// EVOLUCAO — CAPTURAR VALORES
// ==========================================

function obterDadosEvolucao() {
    return {
        nex: Number(document.getElementById("evolucao-nex").value),
        pv: Number(document.getElementById("evolucao-pv").value),
        pe: Number(document.getElementById("evolucao-pe").value),
        san: Number(document.getElementById("evolucao-san").value),

        atributos: {
            agi: Number(document.getElementById("evolucao-agi").value),
            for: Number(document.getElementById("evolucao-for").value),
            int: Number(document.getElementById("evolucao-int").value),
            pre: Number(document.getElementById("evolucao-pre").value),
            vig: Number(document.getElementById("evolucao-vig").value)
        },

        pericias: document.getElementById("evolucao-pericias").value
            .split("\n")
            .map(x => x.trim())
            .filter(Boolean),

        habilidades: document.getElementById("evolucao-habilidades").value
            .split("\n")
            .map(x => x.trim())
            .filter(Boolean),

        rituais: document.getElementById("evolucao-rituais").value
            .split("\n")
            .map(x => x.trim())
            .filter(Boolean)
    };
}

// ==========================================
// EVOLUCAO — SALVAR
// ==========================================

async function salvarEvolucaoParticipante() {
    if (!participanteEvolucaoAtual ||
        !perfilAtual ||
        perfilAtual.role !== "master") {

        alert("ACESSO NEGADO.");
        return;
    }

    const descricao =
        document.getElementById("evolucao-descricao").value.trim();

    if (!descricao) {
        alert("DESCREVA O QUE MUDOU NESTA EVOLUÇÃO.");
        return;
    }

    const botao = document.querySelector(
        "#painel-evolucao .botao-salvar-ficha"
    );

    botao.disabled = true;
    botao.textContent = "REGISTRANDO EVOLUÇÃO...";

    try {
        const participanteAntigo = participanteEvolucaoAtual;
        const novosDados = obterDadosEvolucao();

        if (
            !Number.isFinite(novosDados.nex) ||
            !Number.isFinite(novosDados.pv) ||
            !Number.isFinite(novosDados.pe) ||
            !Number.isFinite(novosDados.san) ||
            novosDados.nex < 0 ||
            novosDados.nex > 99 ||
            novosDados.pv < 0 ||
            novosDados.pe < 0 ||
            novosDados.san < 0
        ) {
            throw new Error(
                "VERIFIQUE OS VALORES DE NEX, PV, PE E SAN."
            );
        }

        const valoresAntigos = {
            nex: participanteAntigo.nex ?? 0,
            pv: participanteAntigo.pv ?? 0,
            pe: participanteAntigo.pe ?? 0,
            san: participanteAntigo.san ?? 0,

            atributos: participanteAntigo.atributos || {},
            pericias: participanteAntigo.pericias || [],
            habilidades: participanteAntigo.habilidades || [],
            rituais: participanteAntigo.rituais || []
        };

        const { data: participanteAtualizado, error: erroAtualizacao } =
            await supabaseClient
                .from("participantes")
                .update(novosDados)
                .eq("id", participanteAntigo.id)
                .select()
                .single();

        if (erroAtualizacao) {
            throw erroAtualizacao;
        }

        const alteracoes = {
            anterior: valoresAntigos,
            novo: novosDados
        };

        const { error: erroHistorico } = await supabaseClient
            .from("participante_evolucoes")
            .insert({
                participante_id: participanteAntigo.id,
                descricao: descricao,
                alteracoes: alteracoes,
                created_by: usuarioAtualId
            });

        participanteEvolucaoAtual = participanteAtualizado;

        preencherCamposEvolucao(participanteAtualizado);

        await carregarParticipantes();
        await carregarHistoricoEvolucoes(participanteAtualizado.id);

        if (erroHistorico) {
            console.error(
                "ERRO AO REGISTRAR HISTORICO:",
                erroHistorico
            );

            alert(
                "OS DADOS DO PARTICIPANTE FORAM ATUALIZADOS, " +
                "MAS O HISTÓRICO NÃO FOI REGISTRADO: " +
                erroHistorico.message
            );

            return;
        }

        alert("EVOLUÇÃO REGISTRADA COM SUCESSO!");

    } catch (error) {
        console.error("ERRO NA EVOLUÇÃO:", error);

        alert("ERRO AO REGISTRAR EVOLUÇÃO: " + error.message);

    } finally {
        botao.disabled = false;
        botao.textContent = "REGISTRAR EVOLUÇÃO";
    }
}

// ==========================================
// EVOLUCAO — CARREGAR HISTORICO
// ==========================================

async function carregarHistoricoEvolucoes(participanteId) {
    const lista = document.getElementById("lista-evolucoes");

    lista.innerHTML =
        '<p class="arena-vazio">CARREGANDO REGISTROS...</p>';

    const { data, error } = await supabaseClient
        .from("participante_evolucoes")
        .select("*")
        .eq("participante_id", participanteId)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("ERRO AO CARREGAR EVOLUÇÕES:", error);

        lista.innerHTML =
            '<p class="arena-vazio">ERRO AO CARREGAR HISTÓRICO DE EVOLUÇÕES.</p>';

        return;
    }

    lista.innerHTML = "";

    if (!data || data.length === 0) {
        lista.innerHTML =
            '<p class="arena-vazio">NENHUMA EVOLUÇÃO REGISTRADA.</p>';

        return;
    }

    data.forEach(function(registro) {
        const card = document.createElement("div");
        card.className = "historico-card";

        const titulo = document.createElement("h3");
        titulo.textContent = registro.descricao;

        const dataRegistro = document.createElement("p");

        dataRegistro.textContent = new Date(
            registro.created_at
        ).toLocaleString("pt-BR", {
            dateStyle: "short",
            timeStyle: "short"
        });

        const detalhes = document.createElement("details");

        const resumo = document.createElement("summary");
        resumo.textContent = "VER ALTERAÇÕES REGISTRADAS";

        const conteudo = document.createElement("pre");

        conteudo.textContent = JSON.stringify(
            registro.alteracoes,
            null,
            2
        );

        detalhes.append(resumo, conteudo);
        card.append(titulo, dataRegistro, detalhes);

        lista.appendChild(card);
    });
}

// ==========================================
// ARENA — CARREGAR DADOS
// ==========================================

async function carregarDadosArena() {
    if (perfilAtual.role !== "master") return;

    const { data, error } = await supabaseClient
        .from("participantes")
        .select("*")
        .order("nome");

    if (error) {
        console.error(error);
        alert("ERRO AO CARREGAR PARTICIPANTES DA ARENA.");
        return;
    }

    participantesCarregados = data || [];

    atualizarSelecaoArena();
}

// ==========================================
// ARENA — SELECAO DE PARTICIPANTES
// ==========================================

function atualizarSelecaoArena() {
    const equipeA = document.getElementById("arena-equipe-a").value;
    const equipeB = document.getElementById("arena-equipe-b").value;

    const npcs = participantesCarregados.filter(function(p) {
        return (p.tipo || "NPC") === "NPC" &&
            (p.equipe === equipeA || p.equipe === equipeB);
    });

    const players = participantesCarregados.filter(function(p) {
        return p.tipo === "PLAYER";
    });

    preencherSelectArena(
        "arena-selecionar-npc",
        npcs,
        "NPCs disponíveis"
    );

    preencherSelectArena(
        "arena-selecionar-player",
        players,
        "Players cadastrados"
    );

    if (confrontoAtual) {
        atualizarListaCombatentes();
        atualizarSelectsIntencao();
    }
}

function preencherSelectArena(id, participantes, textoInicial) {
    const select = document.getElementById(id);

    select.innerHTML = "";

    const inicial = document.createElement("option");

    inicial.value = "";
    inicial.textContent = textoInicial;

    select.appendChild(inicial);

    participantes.forEach(function(p) {
        const option = document.createElement("option");

        option.value = p.id;
        option.textContent = p.nome;

        select.appendChild(option);
    });
}

// ==========================================
// ARENA — CRIAR CONFRONTO
// ==========================================

function criarConfronto() {
    if (perfilAtual.role !== "master") return;

    const equipeA = document.getElementById("arena-equipe-a").value;
    const equipeB = document.getElementById("arena-equipe-b").value;

    if (equipeA === equipeB) {
        alert("ESCOLHA DUAS EQUIPES DIFERENTES.");
        return;
    }

    const titulo =
        document.getElementById("arena-titulo").value.trim();

    confrontoAtual = {
        id: null,

        titulo: titulo ||
            "CONFRONTO " +
            NOMES_EQUIPES[equipeA] +
            " X " +
            NOMES_EQUIPES[equipeB],

        equipe_a: equipeA,
        equipe_b: equipeB,

        participantes: [],
        intencoes: [],

        status: "Em andamento"
    };

    document.getElementById("arena-nome-confronto").textContent =
        confrontoAtual.titulo;

    document.getElementById("arena-status").textContent =
        "EM ANDAMENTO";

    document.getElementById("arena-confronto").hidden = false;

    atualizarSelecaoArena();
    atualizarListaCombatentes();
    atualizarSelectsIntencao();
    renderizarIntencoes();
}

// ==========================================
// ARENA — ADICIONAR COMBATENTES
// ==========================================

function adicionarNPC() {
    const id = document.getElementById("arena-selecionar-npc").value;

    if (!id) return;

    adicionarCombatente(id);
}

function adicionarPlayer() {
    const id = document.getElementById("arena-selecionar-player").value;

    if (!id) return;

    adicionarCombatente(id);
}

function adicionarCombatente(id) {
    if (!confrontoAtual) return;

    const participante = participantesCarregados.find(
        p => p.id === id
    );

    if (!participante) return;

    const jaExiste = confrontoAtual.participantes.some(
        p => p.id === id
    );

    if (jaExiste) {
        alert("ESSE PARTICIPANTE JÁ ESTÁ NO CONFRONTO.");
        return;
    }

    confrontoAtual.participantes.push({
        id: participante.id,
        nome: participante.nome,
        tipo: participante.tipo || "NPC",
        equipe: participante.equipe,
        iniciativa: 0
    });

    atualizarListaCombatentes();
    atualizarSelectsIntencao();
}

function removerCombatente(id) {
    if (!confrontoAtual) return;

    confrontoAtual.participantes =
        confrontoAtual.participantes.filter(p => p.id !== id);

    confrontoAtual.intencoes =
        confrontoAtual.intencoes.filter(i =>
            i.npc_id !== id && i.player_id !== id
        );

    atualizarListaCombatentes();
    atualizarSelectsIntencao();
    renderizarIntencoes();
}

// ==========================================
// ARENA — INICIATIVA
// ==========================================

function atualizarIniciativa(id, valor) {
    if (!confrontoAtual) return;

    const combatente = confrontoAtual.participantes.find(
        p => p.id === id
    );

    if (!combatente) return;

    combatente.iniciativa = Number(valor) || 0;

    renderizarIniciativa();
}

function atualizarListaCombatentes() {
    const lista = document.getElementById("arena-lista-combatentes");

    lista.innerHTML = "";

    if (!confrontoAtual ||
        confrontoAtual.participantes.length === 0) {

        lista.innerHTML =
            '<p class="arena-vazio">NENHUM COMBATENTE ADICIONADO.</p>';

        renderizarIniciativa();
        return;
    }

    confrontoAtual.participantes.forEach(function(p) {
        const card = document.createElement("div");
        card.className = "combatente-card";

        const info = document.createElement("div");

        const nome = document.createElement("strong");
        nome.textContent = p.nome;

        const tipo = document.createElement("span");
        tipo.textContent = p.tipo === "PLAYER" ? "PLAYER" : "NPC";

        info.append(nome, tipo);

        const equipe = document.createElement("small");

        equipe.textContent = p.tipo === "NPC"
            ? NOMES_EQUIPES[p.equipe] || p.equipe
            : "PERSONAGEM DE JOGADOR";

        const remover = document.createElement("button");

        remover.textContent = "REMOVER";
        remover.onclick = () => removerCombatente(p.id);

        card.append(info, equipe, remover);

        lista.appendChild(card);
    });

    renderizarIniciativa();
}

function renderizarIniciativa() {
    const lista = document.getElementById("arena-iniciativa");

    lista.innerHTML = "";

    if (!confrontoAtual ||
        confrontoAtual.participantes.length === 0) {

        lista.innerHTML =
            '<p class="arena-vazio">AGUARDANDO COMBATENTES.</p>';

        return;
    }

    const ordenados = [...confrontoAtual.participantes].sort(
        function(a, b) {
            return b.iniciativa - a.iniciativa;
        }
    );

    ordenados.forEach(function(p, indice) {
        const linha = document.createElement("div");
        linha.className = "iniciativa-card";

        const posicao = document.createElement("span");
        posicao.className = "iniciativa-posicao";

        posicao.textContent = String(indice + 1).padStart(2, "0");

        const nome = document.createElement("strong");
        nome.textContent = p.nome;

        const campo = document.createElement("input");

        campo.type = "number";
        campo.value = p.iniciativa;
        campo.placeholder = "INICIATIVA";

        campo.onchange = () => {
            atualizarIniciativa(p.id, campo.value);
        };

        linha.append(posicao, nome, campo);

        lista.appendChild(linha);
    });
}

// ==========================================
// ARENA — GUERRA DE INTENCAO
// ==========================================

function atualizarSelectsIntencao() {
    const npcs = (confrontoAtual?.participantes || [])
        .filter(p => p.tipo === "NPC");

    const players = (confrontoAtual?.participantes || [])
        .filter(p => p.tipo === "PLAYER");

    preencherSelectArena(
        "intencao-npc",
        npcs,
        "Selecionar NPC"
    );

    preencherSelectArena(
        "intencao-player",
        players,
        "Selecionar PLAYER"
    );
}

function adicionarIntencao() {
    if (!confrontoAtual) return;

    const npcId = document.getElementById("intencao-npc").value;
    const playerId = document.getElementById("intencao-player").value;

    if (!npcId || !playerId) {
        alert("SELECIONE UM NPC E UM PLAYER.");
        return;
    }

    const jaExiste = confrontoAtual.intencoes.some(function(i) {
        return i.npc_id === npcId;
    });

    if (jaExiste) {
        alert("ESSE NPC JÁ POSSUI UMA INTENÇÃO VINCULADA.");
        return;
    }

    const npc = confrontoAtual.participantes.find(
        p => p.id === npcId
    );

    const player = confrontoAtual.participantes.find(
        p => p.id === playerId
    );

    if (!npc || !player) return;

    confrontoAtual.intencoes.push({
        npc_id: npcId,
        npc_nome: npc.nome,

        player_id: playerId,
        player_nome: player.nome
    });

    renderizarIntencoes();
}

function removerIntencao(npcId) {
    if (!confrontoAtual) return;

    confrontoAtual.intencoes =
        confrontoAtual.intencoes.filter(
            i => i.npc_id !== npcId
        );

    renderizarIntencoes();
}

function renderizarIntencoes() {
    const lista = document.getElementById("lista-intencoes");

    lista.innerHTML = "";

    if (!confrontoAtual ||
        confrontoAtual.intencoes.length === 0) {

        lista.innerHTML =
            '<p class="arena-vazio">NENHUMA INTENÇÃO VINCULADA.</p>';

        return;
    }

    confrontoAtual.intencoes.forEach(function(i) {
        const card = document.createElement("div");
        card.className = "intencao-card";

        const npc = document.createElement("strong");
        npc.textContent = i.npc_nome;

        const seta = document.createElement("span");
        seta.textContent = "↔";

        const player = document.createElement("strong");
        player.textContent = i.player_nome;

        const remover = document.createElement("button");

        remover.textContent = "DESVINCULAR";
        remover.onclick = () => removerIntencao(i.npc_id);

        card.append(npc, seta, player, remover);

        lista.appendChild(card);
    });
}

// ==========================================
// ARENA — SALVAR CONFRONTO
// ==========================================

async function salvarConfronto() {
    if (!confrontoAtual || perfilAtual.role !== "master") {
        return false;
    }

    const botao = document.querySelector(
        ".arena-acoes .botao-salvar-ficha"
    );

    if (botao) {
        botao.disabled = true;
        botao.textContent = "SALVANDO...";
    }

    const dados = {
        titulo: confrontoAtual.titulo,
        equipe_a: confrontoAtual.equipe_a,
        equipe_b: confrontoAtual.equipe_b,
        participantes: confrontoAtual.participantes,
        intencoes: confrontoAtual.intencoes,
        status: confrontoAtual.status
    };

    let resultado;

    if (confrontoAtual.id) {
        resultado = await supabaseClient
            .from("arena_confrontos")
            .update(dados)
            .eq("id", confrontoAtual.id)
            .select()
            .single();

    } else {
        resultado = await supabaseClient
            .from("arena_confrontos")
            .insert(dados)
            .select()
            .single();
    }

    if (botao) {
        botao.disabled = false;
        botao.textContent = "SALVAR CONFRONTO";
    }

    if (resultado.error) {
        console.error(resultado.error);

        alert(
            "ERRO AO SALVAR CONFRONTO: " +
            resultado.error.message
        );

        return false;
    }

    confrontoAtual.id = resultado.data.id;

    alert("CONFRONTO SALVO COM SUCESSO!");

    return true;
}

// ==========================================
// ARENA — ENCERRAR E NOVO
// ==========================================

async function encerrarConfronto() {
    if (!confrontoAtual) return;

    const confirmar = confirm(
        "DESEJA ENCERRAR ESTE CONFRONTO?"
    );

    if (!confirmar) return;

    confrontoAtual.status = "Encerrado";

    const salvo = await salvarConfronto();

    if (!salvo) {
        confrontoAtual.status = "Em andamento";
        return;
    }

    document.getElementById("arena-status").textContent =
        "ENCERRADO";

    await carregarHistorico();
}

function novoConfronto() {
    const confirmar = confirm(
        "ABANDONAR O CONFRONTO ATUAL? SALVE ANTES SE QUISER MANTER OS DADOS."
    );

    if (!confirmar) return;

    confrontoAtual = null;

    document.getElementById("arena-confronto").hidden = true;
    document.getElementById("arena-titulo").value = "";
}

// ==========================================
// HISTORICO DE CONFRONTOS
// ==========================================

async function carregarHistorico() {
    if (perfilAtual.role !== "master") return;

    const lista = document.getElementById("lista-historico");

    const { data, error } = await supabaseClient
        .from("arena_confrontos")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        console.error(error);

        lista.textContent = "ERRO AO CARREGAR HISTÓRICO.";

        return;
    }

    lista.innerHTML = "";

    if (!data || data.length === 0) {
        lista.innerHTML =
            '<p class="arena-vazio">NENHUM CONFRONTO REGISTRADO.</p>';

        return;
    }

    data.forEach(function(confronto) {
        const card = document.createElement("div");
        card.className = "historico-card";

        const titulo = document.createElement("h3");
        titulo.textContent = confronto.titulo;

        const equipes = document.createElement("p");

        equipes.textContent =
            (NOMES_EQUIPES[confronto.equipe_a] ||
                confronto.equipe_a) +
            " X " +
            (NOMES_EQUIPES[confronto.equipe_b] ||
                confronto.equipe_b);

        const status = document.createElement("span");
        status.textContent = confronto.status;

        const quantidade = document.createElement("p");

        quantidade.textContent =
            (confronto.participantes || []).length +
            " COMBATENTES REGISTRADOS";

        const abrir = document.createElement("button");

        abrir.textContent = "ABRIR CONFRONTO";
        abrir.onclick = () => abrirConfrontoSalvo(confronto);

        card.append(titulo, equipes, status, quantidade, abrir);

        lista.appendChild(card);
    });
}

// ==========================================
// ABRIR CONFRONTO SALVO
// ==========================================

function abrirConfrontoSalvo(confronto) {
    confrontoAtual = {
        id: confronto.id,

        titulo: confronto.titulo,
        equipe_a: confronto.equipe_a,
        equipe_b: confronto.equipe_b,

        participantes: confronto.participantes || [],
        intencoes: confronto.intencoes || [],

        status: confronto.status
    };

    document.getElementById("arena-equipe-a").value =
        confronto.equipe_a;

    document.getElementById("arena-equipe-b").value =
        confronto.equipe_b;

    document.getElementById("arena-titulo").value =
        confronto.titulo;

    document.getElementById("arena-nome-confronto").textContent =
        confronto.titulo;

    document.getElementById("arena-status").textContent =
        confronto.status.toUpperCase();

    document.getElementById("arena-confronto").hidden = false;

    atualizarSelecaoArena();
    atualizarListaCombatentes();
    atualizarSelectsIntencao();
    renderizarIntencoes();

    const links = document.querySelectorAll(".sidebar nav a");

    mostrarPagina("arena", links[3]);
}

// ==========================================
// MELHORIAS DA MANSÃO
// ==========================================

function normalizarTexto(valor) {
    return String(valor || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}

function obterBaseMansao() {
    const listaBases = Object.values(bases || {});

    return (
        listaBases.find(function(base) {
            const eq = normalizarTexto(base.equipe);
            const loc = normalizarTexto(base.local);
            const id = normalizarTexto(base.id);
            return (
                eq === "mansao" ||
                eq === "players" ||
                loc.includes("mansao") ||
                id.includes("mansao")
            );
        }) || null
    );
}

function renderizarRecursosEspeciais() {
    const container = document.getElementById("lista-recursos-especiais");
    if (!container) return;

    const recursos = [
        {
            nome: "MATERIAIS DE ENFERMARIA",
            melhoria: "Enfermaria improvisada",
            efeito: "Dormir sempre recebe cuidados prolongados (OPRPG, p. 46)."
        },
        {
            nome: "DOCUMENTOS DOS PERDIDOS / OUTROS",
            melhoria: "Biblioteca do Pomba",
            efeito: "Pomba revela novas informações todo dia ou muda bônus de Ler para +2d6."
        },
        {
            nome: "PRODUTOS DOS EMBARALHADOS",
            melhoria: "Sala de música",
            efeito: "Dançar no interlúdio dá +2 em Agi/Pre e -2 em For/Vig até o fim do dia."
        },
        {
            nome: "VINHOS DOS PECAMINOSOS",
            melhoria: "Adega de vinho",
            efeito: "Beber vinho de Sangue dá +2 em For/Vig e -2 em Int/Pre até o fim do dia."
        },
        {
            nome: "CARRO DOS AÇOUGUEIROS",
            melhoria: "Garagem",
            efeito: "Permite guardar o carro na base (sem efeitos de regras)."
        }
    ];

    container.innerHTML = "";

    recursos.forEach(function(rec) {
        const card = document.createElement("div");
        card.className = "historico-card";

        const titulo = document.createElement("h3");
        titulo.textContent = rec.nome;

        const vinculo = document.createElement("p");
        vinculo.textContent = "MELHORIA VINCULADA: " + rec.melhoria;

        const efeito = document.createElement("p");
        efeito.textContent = rec.efeito;

        card.append(titulo, vinculo, efeito);
        container.appendChild(card);
    });
}

// ==========================================
// CARREGAR PAINEL DE MELHORIAS
// ==========================================

async function carregarPainelMelhorias() {
    const painel = document.getElementById("painel-melhorias");
    if (!painel) return;

    const uuidMansao = "9048e61e-b456-4e1a-b501-2f0ca3b2a1d3";
    const baseMansao = obterBaseMansao();
    const baseAtualObj = bases[baseSelecionada];
    const idAtual = String(baseSelecionada || "").toLowerCase().trim();

    const ehMansao =
        perfilAtual?.role === "player" ||
        idAtual === uuidMansao ||
        Boolean(baseMansao && baseSelecionada === baseMansao.id) ||
        normalizarTexto(baseSelecionada).includes("mansao") ||
        normalizarTexto(baseAtualObj?.local).includes("mansao") ||
        normalizarTexto(baseAtualObj?.equipe).includes("mansao");

    if (!ehMansao) {
        painel.hidden = true;
        return;
    }

    painel.hidden = false;
    renderizarRecursosEspeciais();

    const souMestre = perfilAtual?.role === "master";

    const painelAprovacao = document.getElementById(
        "painel-aprovacao-melhorias"
    );
    if (painelAprovacao) {
        painelAprovacao.hidden = !souMestre;
    }

    const formulario = document.getElementById("formulario-melhoria");
    if (formulario) {
        formulario.hidden = true;
    }

    await carregarCatalogoMelhorias(baseMansao);
    await carregarSolicitacoesMelhorias(baseMansao);
    await carregarHistoricoMelhorias(baseMansao);
}

// ==========================================
// CARREGAR CATÁLOGO DE MELHORIAS
// ==========================================

async function carregarCatalogoMelhorias(baseMansao = obterBaseMansao()) {
    const lista = document.getElementById("lista-melhorias");
    if (!lista) return;

    lista.innerHTML = '<p class="arena-vazio">CARREGANDO MELHORIAS...</p>';

    const { data, error } = await supabaseClient
        .from("melhorias_catalogo")
        .select("*");

    if (error) {
        console.error("ERRO CATALOGO MELHORIAS:", error);
        lista.innerHTML =
            `<p class="arena-vazio">ERRO AO CARREGAR MELHORIAS: ${error.message}</p>`;
        return;
    }

    melhoriasCatalogo = (data || []).filter(function(item) {
        return item.ativa !== false;
    });

    let compradas = [];

    if (baseMansao?.id) {
        const { data: dadosCompradas, error: erroCompradas } =
            await supabaseClient
                .from("base_melhorias")
                .select("*")
                .eq("base_id", baseMansao.id);

        if (erroCompradas) {
            console.error("ERRO BASE_MELHORIAS:", erroCompradas);
        } else {
            compradas = dadosCompradas || [];
        }
    }

    lista.innerHTML = "";

    if (perfilAtual?.role === "master") {
        const barraMestre = document.createElement("div");
        barraMestre.className = "form-botoes";

        const btnNovo = document.createElement("button");
        btnNovo.type = "button";
        btnNovo.textContent = "+ CADASTRAR MELHORIA NO CATÁLOGO";
        btnNovo.onclick = abrirCadastroMelhoria;

        barraMestre.appendChild(btnNovo);
        lista.appendChild(barraMestre);
    }

    if (melhoriasCatalogo.length === 0) {
        const vazio = document.createElement("div");
        vazio.className = "arena-vazio";
        vazio.innerHTML = `
            <p>NENHUMA MELHORIA CADASTRADA AINDA.</p>
            <p>Use o botão acima para cadastrar (ex.: Limpeza da base, Filtro de água, Geladeira, Camas...).</p>
        `;
        lista.appendChild(vazio);

        const totalElemento = document.getElementById("total-melhorias");
        if (totalElemento) totalElemento.textContent = "0";
        return;
    }

    melhoriasCatalogo.forEach(function(melhoria) {
        const registro = compradas.find(
            item => item.melhoria_id === melhoria.id
        );

        const nivel = registro?.nivel || 0;
        const maxNivel =
            melhoria.max_nivel ??
            melhoria.nivel_maximo ??
            melhoria.nivel_max ??
            1;

        const textoDescricao =
            melhoria.descricao ||
            melhoria.beneficio ||
            melhoria.efeito ||
            melhoria.texto ||
            melhoria.desc ||
            "SEM DESCRIÇÃO.";

        const custoAgua =
            melhoria.custo_aguas ??
            melhoria.custo_agua ??
            melhoria.agua ??
            0;

        const custoComida =
            melhoria.custo_comidas ??
            melhoria.custo_comida ??
            melhoria.comida ??
            0;

        const custoSucata =
            melhoria.custo_sucata ??
            melhoria.custo_sucatas ??
            melhoria.sucata ??
            0;

        const card = document.createElement("div");
        card.className = "historico-card";

        const titulo = document.createElement("h3");
        titulo.textContent = melhoria.nome;

        const descricao = document.createElement("p");
        descricao.textContent = textoDescricao;

        const nivelTexto = document.createElement("p");
        nivelTexto.textContent = `NÍVEL: ${nivel}/${maxNivel}`;

        const custos = document.createElement("p");
        custos.textContent =
            `CUSTO: ${custoAgua} ÁGUA // ` +
            `${custoComida} COMIDA // ` +
            `${custoSucata} SUCATA`;

        card.append(titulo, descricao, nivelTexto, custos);

        if (nivel >= maxNivel) {
            const concluida = document.createElement("p");
            concluida.textContent = "NÍVEL MÁXIMO ATINGIDO";
            card.appendChild(concluida);
        } else {
            const botao = document.createElement("button");
            botao.type = "button";
            botao.textContent = "SOLICITAR CONSTRUÇÃO";
            botao.onclick = () => abrirFormularioMelhoria(melhoria);
            card.appendChild(botao);
        }

        // BOTÃO DE REVERTER (APENAS PARA MESTRE E SE TIVER NÍVEL ATIVO)
        if (perfilAtual?.role === "master" && nivel > 0) {
            const btnReverter = document.createElement("button");
            btnReverter.type = "button";
            btnReverter.className = "botao-reverter-melhoria";
            btnReverter.textContent = "REVERTER MELHORIA";
            btnReverter.onclick = () =>
                reverterMelhoriaMansao(melhoria.id, melhoria.nome);
            card.appendChild(btnReverter);
        }

        lista.appendChild(card);
    });

    const total = compradas.reduce(
        (soma, item) => soma + (Number(item.nivel) || 0),
        0
    );

    const totalElemento = document.getElementById("total-melhorias");
    if (totalElemento) {
        totalElemento.textContent = String(total);
    }
}

// ==========================================
// FORMULÁRIO DE SOLICITAÇÃO
// ==========================================

async function abrirFormularioMelhoria(melhoria) {
    if (!perfilAtual) return;

    const formulario = document.getElementById("formulario-melhoria");
    const formSolicitacao = document.getElementById(
        "form-solicitar-melhoria"
    );
    const formCadastro = document.getElementById(
        "form-cadastrar-melhoria"
    );

    formulario.hidden = false;
    if (formSolicitacao) formSolicitacao.hidden = false;
    if (formCadastro) formCadastro.hidden = true;

    document.getElementById("melhoria-selecionada").value = melhoria.id;
    document.getElementById("nome-melhoria-selecionada").textContent =
        melhoria.nome;

    const select = document.getElementById("personagem-melhoria");
    select.innerHTML = '<option value="">SELECIONE O PERSONAGEM</option>';

    const { data, error } = await supabaseClient
        .from("participantes")
        .select("id, nome, tipo, equipe")
        .order("nome");

    if (error) {
        console.error("ERRO AO CARREGAR PERSONAGENS:", error);
    }

    const permitidos = (data || []).filter(function(personagem) {
        const tipo = String(personagem.tipo || "").toUpperCase();
        const eq = normalizarTexto(personagem.equipe);
        return tipo === "PLAYER" || eq === "mansao";
    });

    if (permitidos.length === 0) {
        const optionVazio = document.createElement("option");
        optionVazio.value = "";
        optionVazio.textContent = "NENHUM PERSONAGEM DA MANSÃO CADASTRADO";
        select.appendChild(optionVazio);
    } else {
        permitidos.forEach(function(personagem) {
            const option = document.createElement("option");
            option.value = personagem.id;
            const rotulo = personagem.tipo === "PLAYER" ? " [PLAYER]" : " [MANSÃO]";
            option.textContent = personagem.nome + rotulo;
            select.appendChild(option);
        });
    }

    formulario.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

function fecharFormularioMelhoria() {
    document.getElementById("formulario-melhoria").hidden = true;

    const formSolicitacao = document.getElementById(
        "form-solicitar-melhoria"
    );
    const formCadastro = document.getElementById(
        "form-cadastrar-melhoria"
    );

    if (formSolicitacao) formSolicitacao.reset();
    if (formCadastro) {
        formCadastro.reset();
        formCadastro.hidden = true;
    }
}

// ==========================================
// ENVIAR SOLICITAÇÃO
// ==========================================

async function solicitarMelhoria(event) {
    event.preventDefault();

    const base = obterBaseMansao();
    if (!base) {
        alert("BASE DA MANSÃO NÃO ENCONTRADA.");
        return;
    }

    const melhoriaId = document.getElementById("melhoria-selecionada").value;
    const participanteId = document.getElementById(
        "personagem-melhoria"
    ).value;
    const pericia = document.getElementById("pericia-melhoria").value.trim();
    const descricao = document
        .getElementById("descricao-melhoria")
        .value.trim();

    if (!melhoriaId || !participanteId || !pericia || !descricao) {
        alert("PREENCHA TODOS OS CAMPOS.");
        return;
    }

    const botao = event.submitter;
    if (botao) {
        botao.disabled = true;
        botao.textContent = "ENVIANDO...";
    }

    try {
        const { error } = await supabaseClient
            .from("solicitacoes_melhorias")
            .insert({
                base_id: base.id,
                melhoria_id: melhoriaId,
                participante_id: participanteId,
                pericia: pericia,
                descricao: descricao,
                created_by: usuarioAtualId
            });

        if (error) throw error;

        fecharFormularioMelhoria();
        await carregarSolicitacoesMelhorias(base);

        alert("SOLICITAÇÃO ENVIADA AO MESTRE!");
    } catch (error) {
        console.error(error);
        alert("ERRO AO ENVIAR: " + error.message);
    } finally {
        if (botao) {
            botao.disabled = false;
            botao.textContent = "ENVIAR SOLICITAÇÃO";
        }
    }
}

// ==========================================
// CARREGAR SOLICITAÇÕES
// ==========================================

async function carregarSolicitacoesMelhorias(base = obterBaseMansao()) {
    const lista = document.getElementById("lista-solicitacoes-melhorias");
    const uuidMansao = "9048e61e-b456-4e1a-b501-2f0ca3b2a1d3";
    const idBase = base?.id || uuidMansao;

    let query = supabaseClient
        .from("solicitacoes_melhorias")
        .select(`
            *,
            melhorias_catalogo(nome),
            participantes(nome)
        `);

    if (idBase) {
        query = query.eq("base_id", idBase);
    }

    const { data, error } = await query;

    if (error) {
        console.error("ERRO AO CARREGAR SOLICITAÇÕES:", error);
        if (lista) {
            lista.innerHTML =
                `<p class="arena-vazio">ERRO AO CARREGAR SOLICITAÇÕES: ${error.message}</p>`;
        }
        return;
    }

    solicitacoesMelhorias = data || [];

    const pendentes = solicitacoesMelhorias.filter(function(item) {
        return normalizarTexto(item.status || "pendente") === "pendente";
    });

    const totalElemento = document.getElementById(
        "total-solicitacoes-melhorias"
    );
    if (totalElemento) {
        totalElemento.textContent = String(pendentes.length);
    }

    renderizarSolicitacoesMelhorias(pendentes);
}

// ==========================================
// RENDERIZAR SOLICITAÇÕES
// ==========================================

function renderizarSolicitacoesMelhorias(pendentes) {
    const lista = document.getElementById("lista-solicitacoes-melhorias");
    if (!lista) return;

    lista.innerHTML = "";

    const souMestre = perfilAtual?.role === "master";

    if (souMestre && pendentes.length === 0) {
        lista.innerHTML =
            '<p class="arena-vazio">NENHUMA SOLICITAÇÃO PENDENTE.</p>';
        return;
    }

    const exibidas = souMestre ? pendentes : solicitacoesMelhorias;

    if (exibidas.length === 0) {
        lista.innerHTML =
            '<p class="arena-vazio">NENHUMA SOLICITAÇÃO ENVIADA.</p>';
        return;
    }

    exibidas.forEach(function(item) {
        const card = document.createElement("div");
        card.className = "historico-card";

        const titulo = document.createElement("h3");
        titulo.textContent = item.melhorias_catalogo?.nome || "MELHORIA";

        const personagem = document.createElement("p");
        personagem.textContent =
            "PERSONAGEM: " + (item.participantes?.nome || "DESCONHECIDO");

        const pericia = document.createElement("p");
        pericia.textContent = "PERÍCIA: " + (item.pericia || "-");

        const descricao = document.createElement("p");
        descricao.textContent = item.descricao || "";

        const status = document.createElement("p");
        status.textContent = "STATUS: " + (item.status || "Pendente");

        card.append(titulo, personagem, pericia, descricao, status);

        if (
            souMestre &&
            normalizarTexto(item.status || "pendente") === "pendente"
        ) {
            const resultado = document.createElement("textarea");
            resultado.placeholder = "OBSERVAÇÃO DO MESTRE (OPCIONAL)";

            const aprovar = document.createElement("button");
            aprovar.type = "button";
            aprovar.textContent = "APROVAR";
            aprovar.onclick = () =>
                analisarSolicitacaoMelhoria(item.id, true, resultado.value);

            const rejeitar = document.createElement("button");
            rejeitar.type = "button";
            rejeitar.textContent = "REJEITAR";
            rejeitar.onclick = () =>
                analisarSolicitacaoMelhoria(item.id, false, resultado.value);

            card.append(resultado, aprovar, rejeitar);
        }

        lista.appendChild(card);
    });
}

// ==========================================
// APROVAR OU REJEITAR SOLICITAÇÃO
// ==========================================

async function analisarSolicitacaoMelhoria(id, aprovar, resultado) {
    if (perfilAtual?.role !== "master") {
        alert("ACESSO NEGADO.");
        return;
    }

    const mensagem = aprovar
        ? "APROVAR A CONSTRUÇÃO? OS RECURSOS SERÃO DESCONTADOS."
        : "REJEITAR ESTA SOLICITAÇÃO?";

    if (!confirm(mensagem)) return;

    try {
        const { data, error } = await supabaseClient.rpc(
            "analisar_solicitacao_melhoria",
            {
                p_solicitacao_id: id,
                p_aprovar: aprovar,
                p_resultado: resultado || ""
            }
        );

        if (error) throw error;

        alert(
            aprovar
                ? "CONSTRUÇÃO APROVADA! NOVO NÍVEL: " + data.novo_nivel
                : "SOLICITAÇÃO REJEITADA."
        );

        await carregarBases();
        await carregarPainelMelhorias();
    } catch (error) {
        console.error(error);
        alert("ERRO AO ANALISAR: " + error.message);
    }
}

async function reverterMelhoriaMansao(melhoriaId, nomeMelhoria = "esta melhoria") {
    if (perfilAtual?.role !== "master") {
        alert("APENAS O MESTRE PODE REVERTER MELHORIAS.");
        return;
    }

    const confirmar = confirm(
        `DESEJA REVERTER "${nomeMelhoria.toUpperCase()}" E DEVOLVER A SUCATA DA MANSÃO?`
    );

    if (!confirmar) return;

    const { data, error } = await supabaseClient.rpc("reverter_melhoria_mansao", {
        p_melhoria_id: melhoriaId
    });

    if (error) {
        console.error(error);
        alert("ERRO AO REVERTER MELHORIA: " + error.message);
        return;
    }

    alert(
        `MELHORIA REVERTIDA! NÍVEL ATUAL: ${data?.novo_nivel ?? 0} | SUCATA DEVOLVIDA: ${data?.sucata_devolvida ?? 0}`
    );

if (typeof carregarBases === "function") await carregarBases();
    if (typeof carregarPainelMelhorias === "function") await carregarPainelMelhorias();
}

// ==========================================
// HISTÓRICO DE CONSTRUÇÕES
// ==========================================

async function carregarHistoricoMelhorias(base = obterBaseMansao()) {
    const lista = document.getElementById("historico-melhorias");
    if (!lista || !base?.id) return;

    const { data, error } = await supabaseClient
        .from("solicitacoes_melhorias")
        .select(`
            *,
            melhorias_catalogo(nome),
            participantes(nome)
        `)
        .eq("base_id", base.id)
        .neq("status", "Pendente")
        .order("reviewed_at", { ascending: false });

    if (error) {
        console.error(error);
        lista.textContent = "ERRO AO CARREGAR HISTÓRICO.";
        return;
    }

    lista.innerHTML = "";

    if (!data || data.length === 0) {
        lista.innerHTML =
            '<p class="arena-vazio">NENHUMA MELHORIA REGISTRADA.</p>';
        return;
    }

    data.forEach(function(item) {
        const card = document.createElement("div");
        card.className = "historico-card";

        const titulo = document.createElement("h3");
        titulo.textContent = item.melhorias_catalogo?.nome || "MELHORIA";

        const personagem = document.createElement("p");
        personagem.textContent =
            "PERSONAGEM: " + (item.participantes?.nome || "DESCONHECIDO");

        const status = document.createElement("p");
        status.textContent = "RESULTADO: " + item.status;

        const observacao = document.createElement("p");
        observacao.textContent = item.resultado || "SEM OBSERVAÇÕES.";

        const dataRegistro = document.createElement("small");
        dataRegistro.textContent = item.reviewed_at
            ? new Date(item.reviewed_at).toLocaleString("pt-BR")
            : "";

        card.append(titulo, personagem, status, observacao, dataRegistro);
        lista.appendChild(card);
    });
}

// ==========================================
// CADASTRAR MELHORIA — MESTRE
// ==========================================

function abrirCadastroMelhoria() {
    if (perfilAtual?.role !== "master") return;

    const form = document.getElementById("formulario-melhoria");
    form.hidden = false;

    const formSolicitacao = document.getElementById(
        "form-solicitar-melhoria"
    );
    if (formSolicitacao) formSolicitacao.hidden = true;

    const formCadastro = document.getElementById(
        "form-cadastrar-melhoria"
    );
    if (formCadastro) formCadastro.hidden = false;

    form.scrollIntoView({ behavior: "smooth" });
}

async function cadastrarMelhoriaCatalogo(event) {
    event.preventDefault();

    if (perfilAtual?.role !== "master") {
        alert("ACESSO NEGADO.");
        return;
    }

    const nome = document.getElementById("cadastro-melhoria-nome").value.trim();
    const descricao = document
        .getElementById("cadastro-melhoria-descricao")
        .value.trim();
    const custoAguas = Number(
        document.getElementById("cadastro-melhoria-aguas").value
    );
    const custoComidas = Number(
        document.getElementById("cadastro-melhoria-comidas").value
    );
    const custoSucata = Number(
        document.getElementById("cadastro-melhoria-sucata").value
    );
    const maxNivel = Number(
        document.getElementById("cadastro-melhoria-max").value
    );

    if (
        !nome ||
        !Number.isInteger(custoAguas) ||
        !Number.isInteger(custoComidas) ||
        !Number.isInteger(custoSucata) ||
        !Number.isInteger(maxNivel) ||
        custoAguas < 0 ||
        custoComidas < 0 ||
        custoSucata < 0 ||
        maxNivel < 1
    ) {
        alert("VERIFIQUE OS DADOS.");
        return;
    }

    const botao = event.submitter;
    if (botao) {
        botao.disabled = true;
        botao.textContent = "CADASTRANDO...";
    }

    try {
        const { error } = await supabaseClient
            .from("melhorias_catalogo")
            .insert({
                nome,
                descricao,
                custo_aguas: custoAguas,
                custo_comidas: custoComidas,
                custo_sucata: custoSucata,
                max_nivel: maxNivel,
                ativa: true
            });

        if (error) throw error;

        event.target.reset();
        await carregarPainelMelhorias();

        alert("MELHORIA CADASTRADA!");
    } catch (error) {
        console.error(error);
        alert("ERRO AO CADASTRAR: " + error.message);
    } finally {
        if (botao) {
            botao.disabled = false;
            botao.textContent = "CADASTRAR MELHORIA";
        }
    }
}

async function carregarEstadoCampanha() {
    const { data, error } = await supabaseClient
        .from("estado_campanha")
        .select("*")
        .eq("id", "principal")
        .single();

    if (!error && data) {
        diaAtual = Number(data.dia_atual) || 1;
        equipesAtivas = Number(data.equipes_ativas) || 0;
        ritualAtivo = Boolean(data.ritual_ativo);
    }

    atualizarVisaoGeral();
    renderizarControlesMestreInicio();
}

async function salvarEstadoCampanha() {
    if (perfilAtual?.role !== "master") return;

    const { error } = await supabaseClient
        .from("estado_campanha")
        .upsert({
            id: "principal",
            dia_atual: Number(diaAtual) || 1,
            equipes_ativas: Number(equipesAtivas) || 0,
            ritual_ativo: Boolean(ritualAtivo),
            updated_at: new Date().toISOString()
        });

    if (error) {
        console.error("ERRO AO SALVAR ESTADO DA CAMPANHA:", error);
    }
}

function atualizarVisaoGeral() {
    const elDiaNum = document.getElementById("inicio-dia-numero");
    const elDiaTxt = document.getElementById("inicio-dia-texto");
    const elEqNum = document.getElementById("inicio-equipes-numero");
    const elEqTxt = document.getElementById("inicio-equipes-texto");
    const elRitual = document.getElementById("inicio-ritual-estado");

    const diaFormatado = String(Number(diaAtual) || 1).padStart(2, "0");
    const eqFormatado = String(Number(equipesAtivas) || 0).padStart(2, "0");

    if (elDiaNum) elDiaNum.textContent = diaFormatado;
    if (elDiaTxt) {
        elDiaTxt.textContent =
            Number(diaAtual) === 1 ? "PRIMEIRO DIA" : `DIA ${diaFormatado} EM ANDAMENTO`;
    }

    if (elEqNum) elEqNum.textContent = eqFormatado;
    if (elEqTxt) elEqTxt.textContent = "EQUIPES / VIVOS EM CAMPO";

    if (elRitual) elRitual.textContent = ritualAtivo ? "ATIVO" : "INATIVO";
}

async function alterarDiaCampanha(delta) {
    if (perfilAtual?.role !== "master") return;
    diaAtual = Math.max(1, (Number(diaAtual) || 1) + delta);
    atualizarVisaoGeral();
    await salvarEstadoCampanha();
}

async function alterarEquipesAtivas(delta) {
    if (perfilAtual?.role !== "master") return;
    equipesAtivas = Math.max(0, (Number(equipesAtivas) || 0) + delta);
    atualizarVisaoGeral();
    await salvarEstadoCampanha();
}

function renderizarControlesMestreInicio() {
    const paginaInicio = document.getElementById("pagina-inicio");
    if (!paginaInicio) return;

    let barra = document.getElementById("controles-mestre-inicio");
    if (barra) barra.remove();

    if (perfilAtual?.role !== "master") return;

    barra = document.createElement("div");
    barra.id = "controles-mestre-inicio";
    barra.className = "form-botoes";

    const btnMenosDia = document.createElement("button");
    btnMenosDia.type = "button";
    btnMenosDia.textContent = "- DIA";
    btnMenosDia.onclick = () => alterarDiaCampanha(-1);

    const btnMaisDia = document.createElement("button");
    btnMaisDia.type = "button";
    btnMaisDia.textContent = "+ DIA";
    btnMaisDia.onclick = () => alterarDiaCampanha(1);

    const btnMenosEq = document.createElement("button");
    btnMenosEq.type = "button";
    btnMenosEq.textContent = "- EQUIPES/VIVOS";
    btnMenosEq.onclick = () => alterarEquipesAtivas(-1);

    const btnMaisEq = document.createElement("button");
    btnMaisEq.type = "button";
    btnMaisEq.textContent = "+ EQUIPES/VIVOS";
    btnMaisEq.onclick = () => alterarEquipesAtivas(1);

    barra.append(btnMenosDia, btnMaisDia, btnMenosEq, btnMaisEq);
    paginaInicio.appendChild(barra);
}

// ==========================================
// INICIALIZACAO
// ==========================================

verificarSessao();