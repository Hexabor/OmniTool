// === Guía de uso ===
// Panel de ayuda con buscador, disponible en todas las páginas (botón "Guía"
// junto a "Novedades"). Se abre en la sección del módulo en el que estás.
// El contenido vive en GUIDE_SECTIONS: para añadir o corregir una entrada
// basta con editar este array. Cada entrada es una tarea ("¿Cómo…?") con
// pasos cortos; `tags` son sinónimos extra que el buscador también tiene en cuenta.

const GUIDE_SECTIONS = [
    {
        id: 'general',
        page: 'index.html',
        title: 'General',
        entries: [
            {
                q: '¿Cómo entro con mi tienda?',
                steps: [
                    'En la pantalla de inicio elige tu tienda en el desplegable.',
                    'Escribe la contraseña de la tienda y pulsa <b>Entrar</b>.',
                    'La primera vez que entra una tienda, la contraseña que escribas queda guardada como la de la tienda.',
                ],
                tags: 'login acceso contraseña password',
            },
            {
                q: '¿Cómo cambio de tienda?',
                steps: [
                    'Pulsa <b>Configuración</b>, el último botón de la barra lateral.',
                    'Pulsa <b>Cambiar tienda</b> y vuelve a entrar con la otra tienda.',
                ],
                tags: 'salir cerrar sesión logout',
            },
            {
                q: '¿Dónde se guardan los datos? ¿Los ven mis compañeros?',
                steps: [
                    'Todo se guarda en la nube por tienda: cualquier ordenador o móvil que entre con la misma tienda ve los mismos datos.',
                    'Si alguien ha hecho cambios desde otro equipo, pulsa el botón de <b>refrescar</b> (flechas en círculo) del módulo, o cambia de pestaña y vuelve.',
                ],
                tags: 'nube sincronizar guardar compartir firestore refrescar actualizar',
            },
            {
                q: '¿Dónde veo las novedades de la herramienta?',
                steps: ['Pulsa <b>Novedades</b> en la barra superior. Ahí aparece cada cambio con su fecha.'],
                tags: 'changelog cambios versiones actualizaciones',
            },
            {
                q: '¿Cómo oculto las capibaras?',
                steps: ['En <b>Configuración</b> → <b>Apariencia</b>, desmarca <b>Mostrar capibaras de progreso</b>. Solo afecta a este equipo.'],
                tags: 'mascota ilustraciones apariencia',
            },
            {
                q: '¿Qué hace "Restablecer valores de fábrica"?',
                steps: [
                    'Borra <b>todos</b> los datos de la tienda en la nube, de todos los módulos. No se puede deshacer.',
                    'No lo uses salvo que quieras empezar de cero de verdad.',
                ],
                tags: 'borrar todo reset zona peligrosa',
            },
        ],
    },
    {
        id: 'checklist',
        page: 'checklist.html',
        title: 'Checklist',
        entries: [
            {
                q: '¿Cómo marco una tarea como hecha?',
                steps: [
                    'En el desplegable de la tarea, elige quién la ha hecho.',
                    'Si el desplegable dice "configura el equipo primero", añade antes los nombres del equipo (ver "¿Cómo configuro el equipo?").',
                ],
                tags: 'completar hecho quién marcar',
            },
            {
                q: '¿Cómo empiezo el día?',
                steps: [
                    'Pulsa el botón azul <b>Iniciar</b> de la barra superior.',
                    'Guarda lo hecho el día anterior en el histórico y deja la lista limpia para hoy.',
                ],
                tags: 'nuevo día reiniciar apertura',
            },
            {
                q: '¿Cómo configuro el equipo?',
                steps: [
                    'Entra en modo edición con el botón del lápiz (<b>Editar tareas</b>).',
                    'Pulsa <b>Equipo</b>, escribe cada nombre y pulsa <b>Añadir</b>.',
                    'Estos nombres también se usan como Staff y Formador en Entrenamientos.',
                ],
                tags: 'personal empleados nombres staff miembros',
            },
            {
                q: '¿Cómo creo una checklist nueva (apertura, cierre, limpieza…)?',
                steps: [
                    'Entra en modo edición (lápiz).',
                    'Pulsa el botón <b>Nueva checklist</b>, junto al selector de checklist, y ponle nombre.',
                    'Con el selector <b>Checklist:</b> cambias entre las que tengas. Junto a él están los botones para renombrar y eliminar.',
                ],
                tags: 'crear lista varias renombrar eliminar',
            },
            {
                q: '¿Cómo añado o edito una tarea?',
                steps: [
                    'En modo edición pulsa <b>Añadir tarea</b>.',
                    'Rellena la hora aproximada (24h), el nombre y, si quieres, un enlace (por ejemplo a un manual).',
                    'Opcional: <b>Días sin hacerla antes de crítica</b> para que se ponga en rojo si pasa ese tiempo sin hacerse.',
                    'Para cambiar el orden, arrástrala o usa <b>Ordenar por hora</b>.',
                ],
                tags: 'nueva tarea hora enlace orden reordenar arrastrar',
            },
            {
                q: '¿Por qué una tarea sale en rojo (crítica)?',
                steps: [
                    'Esa tarea tiene configurado un número de días máximo sin hacerse y se ha superado.',
                    'Deja de estar en rojo en cuanto se marca como hecha (o se salta, si está permitido).',
                ],
                tags: 'criticidad crítica roja alerta atrasada',
            },
            {
                q: '¿Qué significa "Saltar" una tarea?',
                steps: [
                    'Saltar cuenta como procesarla: reinicia su contador de días y quita la alerta roja.',
                    'No lo uses en tareas en las que quieras conservar el conteo real (mantenimientos, pedidos…). Si no se hizo, deja el desplegable en blanco.',
                    'Para permitir o impedir saltar una tarea, en modo edición pulsa su icono de saltar (▶|).',
                ],
                tags: 'saltar omitir skip',
            },
            {
                q: '¿Dónde veo lo que se hizo otros días?',
                steps: ['Pulsa el botón de <b>Histórico</b>, junto a <b>Iniciar</b>. Muestra los últimos 14 días, y puedes filtrar por tarea.'],
                tags: 'histórico historial días anteriores registro',
            },
            {
                q: '¿Qué son las tareas persistentes?',
                steps: [
                    'Es el panel de la derecha: tareas que van surgiendo, sin hora y sin reinicio diario.',
                    'Escribe la tarea y pulsa Enter para añadirla. Al marcarla como hecha pasa al <b>Archivo</b>, desde donde se puede consultar.',
                ],
                tags: 'pendientes persistentes archivo panel derecho',
            },
            {
                q: '¿Cómo dejo notas en una tarea?',
                steps: [
                    'Pulsa el icono de notas de la tarea y escribe.',
                    'Al acabar, pulsa <b>Firmar</b> para dejar tu nombre y la fecha, y <b>Guardar</b>.',
                ],
                tags: 'nota comentario firmar consejo',
            },
        ],
    },
    {
        id: 'warranty',
        page: 'warranty.html',
        title: 'Garantías',
        entries: [
            {
                q: '¿Cómo registro una garantía nueva?',
                steps: [
                    'Pulsa <b>Nueva garantía</b>.',
                    'Rellena UMID, tienda origen, Box ID, Box Name, fecha y quién la pide.',
                    'Si el defectuoso del cliente se queda en tienda, marca la casilla e indica el Test Order.',
                ],
                tags: 'crear pedir nueva alta',
            },
            {
                q: '¿Cómo avanzo el estado de una garantía?',
                steps: [
                    'Abre la garantía haciendo clic en su fila.',
                    'Usa los botones de arriba de la ficha: <b>Marcar llegando</b> → <b>Marcar recibido</b> → <b>Marcar entregado</b> → <b>Cerrar caso</b>.',
                    'Cada paso pide la fecha y, cuando corresponde, quién lo hace.',
                ],
                tags: 'estado llegando recibido entregado cerrar flujo',
            },
            {
                q: '¿Cómo registro las llamadas al cliente?',
                steps: [
                    'En la ficha, sección <b>Llamadas al cliente</b>, pulsa <b>+ Añadir llamada</b>.',
                    'Pulsa en "No contactó" para cambiarlo a "Sí contactó" si te cogió el teléfono. La fecha y hora se pueden corregir.',
                ],
                tags: 'llamar teléfono contacto cliente avisar',
            },
            {
                q: 'El cliente no viene a recoger el artículo. ¿Qué hago?',
                steps: [
                    'Con la garantía en <b>Recibido</b>, pulsa <b>Cerrar por abandono</b>.',
                    'Indica fecha, quién la cierra y una nota (por ejemplo, cuántas llamadas se hicieron).',
                    'La garantía pasa a <b>Cerrado › Abandonadas</b> y la unidad puede salir a la venta.',
                ],
                tags: 'abandono no recoge vender venta abandonada',
            },
            {
                q: 'La tienda origen no puede enviarla. ¿Qué hago?',
                steps: [
                    'Pulsa <b>Marcar fallido</b> y escribe el motivo.',
                    'Después decide: <b>Generar nuevo intento</b> para pedirla a otra tienda, o <b>Cerrar sin reintento</b> indicando cómo se resolvió con el cliente (Refund voucher, Refund cash o solución no especificada).',
                    'Mientras no decidas, el fallido sale en el chip <b>Fallido · por decidir</b>.',
                ],
                tags: 'fallido falla no envía sin stock reintento refund voucher cash devolución',
            },
            {
                q: 'Pedí otra unidad por separado y no quedó enlazada al fallido. ¿Cómo lo arreglo?',
                steps: [
                    'Abre el fallido y pulsa <b>Vincular con intento existente</b> (o, desde la garantía nueva, <b>Vincular a fallido anterior</b>).',
                    'Elige la garantía correcta de la lista. Las del mismo artículo salen primero.',
                    'El fallido pasa a Cerrado y la nueva muestra "2º intento" con su historial. Se puede deshacer con <b>Desvincular</b>.',
                ],
                tags: 'vincular enlazar unir intento reintento suelto duplicado',
            },
            {
                q: '¿Qué significa "2º intento" en una garantía?',
                steps: [
                    'Que antes se pidió el mismo caso a otra tienda y falló.',
                    'En la ficha, <b>Intentos anteriores</b> muestra toda la cadena con el motivo de cada fallo. Pulsa uno para abrirlo.',
                ],
                tags: 'intento reintento historial cadena',
            },
            {
                q: '¿Dónde veo las garantías terminadas?',
                steps: [
                    'En el chip <b>Cerrado</b>. La columna <b>Cómo acabó</b> indica si fue Completada, Abandonada o Fallida.',
                    'Usa los sub-filtros para ver solo un tipo.',
                ],
                tags: 'cerradas terminadas archivadas completadas abandonadas fallidas',
            },
            {
                q: 'Me equivoqué de estado. ¿Cómo lo deshago?',
                steps: [
                    'En la ficha, pulsa <b>← Revertir a…</b> (o <b>← Reabrir fallido</b> si lo cerraste sin reintento).',
                    'Vuelve al estado anterior y borra los datos del paso deshecho.',
                ],
                tags: 'deshacer revertir error equivocado reabrir',
            },
            {
                q: '¿Cómo destaco un caso que necesita atención?',
                steps: [
                    'Pulsa la bandera al final de su fila (o en la cabecera de la ficha) y escribe el motivo.',
                    'El caso pasa a la rejilla <b>Atención especial</b> de arriba. Para quitarlo, pulsa la × de su tarjeta.',
                ],
                tags: 'bandera atención especial destacar urgente marcar',
            },
            {
                q: '¿Por qué algunas filas salen en amarillo?',
                steps: ['Son garantías en Pedido o Llegando desde hace 7 días o más. Conviene revisar con la tienda origen.'],
                tags: 'amarillo atrasada antigua stale',
            },
            {
                q: '¿Dónde apunto los datos del defectuoso del cliente?',
                steps: ['En la ficha, sección <b>Defectuoso del cliente</b> → <b>Editar</b>: fecha de venta, tipo de procesamiento (RMA externa, RMA interna o RTO), tienda destino, quién lo investigó y descripción del defecto.'],
                tags: 'defectuoso rma rto test order procesamiento',
            },
            {
                q: '¿Cómo busco o copio el UMID o el Box ID?',
                steps: [
                    'El buscador encuentra por UMID, Box ID, Box Name o Test Order.',
                    'En la tabla, los iconos de copiar ponen el UMID o el Box ID en el portapapeles. Salen en rojo si falta alguno de los dos.',
                ],
                tags: 'buscar copiar umid box id portapapeles',
            },
            {
                q: 'Tengo el monitor vertical. ¿Puedo poner la ficha abajo?',
                steps: ['Sí: pulsa el botón de disposición junto al buscador. La ficha se abre abajo, y puedes arrastrar su borde superior para ajustar el alto. Se recuerda en cada equipo.'],
                tags: 'monitor vertical panel abajo disposición layout',
            },
        ],
    },
    {
        id: 'xfer',
        page: 'xfer-reg.html',
        title: 'Xfer Reg',
        entries: [
            {
                q: '¿Cómo cargo la lista de transferencias?',
                steps: ['Arrastra el CSV <b>Transfer Regular Out</b> a la zona de carga (o haz clic en ella y elígelo).'],
                tags: 'cargar subir csv importar transfer',
            },
            {
                q: '¿Cómo marco cada línea?',
                steps: [
                    'En el desplegable de cada línea elige su estado: Enviado, Vendido en tienda, Ya enviado (RMA…), Printed cover, Buscando no encontrado, No shipeable o REVISAR.',
                    'Con el icono de nota puedes añadir un comentario a la línea.',
                    'La barra de progreso de arriba muestra cuánto llevas.',
                ],
                tags: 'estado enviado vendido nota marcar línea progreso',
            },
            {
                q: '¿Cómo compruebo si un artículo está en la lista antes de enviarlo?',
                steps: [
                    'Escanea su BOX ID con la pistola lectora (o escríbelo) en la barra <b>Buscar BOX ID</b> de arriba. No hace falta hacer clic antes: si no estás escribiendo en otro campo, el escaneo va solo al buscador.',
                    '<b>Verde</b>: está en la lista; te dice a qué tienda va y cuántas unidades quedan por enviar.',
                    '<b>Ámbar</b>: no coincide exactamente (otra condición A/B/C, un dígito distinto o un ID cortado) o ya está todo enviado. Comprueba la etiqueta antes de mandarlo.',
                    '<b>Gris</b>: está en la lista pero ya justificado (Vendido en tienda, RMA…). <b>Rojo</b>: no está en la lista, no lo envíes.',
                    '<b>Ir a la fila</b> te lleva a su línea para marcarla. Tras cada escaneo el campo queda listo para el siguiente; <b>Esc</b> lo borra.',
                ],
                tags: 'buscar buscador box id boxid escanear pistola lectora código barras comprobar enviar condición',
            },
            {
                q: '¿Cómo cambio la forma de agrupar la lista?',
                steps: ['Pulsa el interruptor <b>Secciones</b> para alternar entre agrupar por secciones, por tiendas o por estado.'],
                tags: 'vista agrupar secciones tiendas estado ordenar',
            },
            {
                q: '¿Cómo compruebo lo que se ha enviado de verdad?',
                steps: [
                    'Pulsa <b>Revisión</b> y carga el CSV de Stock Transfers (el enlace para descargarlo está en el <b>?</b> del botón).',
                    'Compara lo declarado con lo enviado: faltan por enviar, tipo incorrecto, envíos no solicitados, etc. Cada lista se puede imprimir.',
                ],
                tags: 'revisión checker comprobar comparar stock transfers verificar',
            },
            {
                q: '¿Dónde veo el resumen y copio los Box IDs?',
                steps: [
                    'Pulsa <b>Resumen</b>: totales por estado y valor.',
                    'Desde ahí puedes copiar los Box IDs (para global fulfilment) o los datos para la plantilla de carátulas, e imprimir la lista de "Buscando no encontrado".',
                ],
                tags: 'resumen totales copiar ids carátulas printing imprimir',
            },
            {
                q: '¿Cómo guardo la semana y empiezo otra?',
                steps: [
                    'Pulsa <b>Archivar</b> y ponle nombre para guardar la lista con sus estados.',
                    'Con <b>Archivo</b> ves y recuperas listas anteriores.',
                    '<b>Limpiar</b> borra la lista actual y todos sus estados. Archívala antes si la quieres conservar.',
                ],
                tags: 'archivar guardar semana recuperar limpiar borrar',
            },
            {
                q: '¿Puedo guardar una copia en el ordenador?',
                steps: ['Sí: los botones de <b>descargar backup local</b> y <b>restaurar backup local</b> guardan o cargan una copia en un archivo.'],
                tags: 'backup copia seguridad descargar restaurar',
            },
        ],
    },
    {
        id: 'adjustments',
        page: 'adjustments.html',
        title: 'Control de ajustes',
        entries: [
            {
                q: '¿Cómo cargo los ajustes?',
                steps: [
                    'Arrastra el CSV <b>Adjustment Report</b> a la zona de carga.',
                    'Puedes cargar varios informes: se van sumando y los repetidos se descartan solos.',
                ],
                tags: 'cargar importar csv adjustment report',
            },
            {
                q: '¿Cómo filtro los ajustes?',
                steps: [
                    'Usa el buscador (Box Name, Box ID, notas, Order Number) y los filtros de semana, mes, categoría, type e importe.',
                    'El botón de limpiar filtros los quita todos a la vez.',
                ],
                tags: 'filtrar buscar semana mes categoría importe',
            },
            {
                q: '¿Cómo excluyo un ajuste del análisis sin borrarlo?',
                steps: ['Desmarca su casilla <b>Filtrar</b>. El ajuste se sigue viendo, pero no cuenta en los totales.'],
                tags: 'excluir ignorar no contar filtrar casilla',
            },
            {
                q: '¿Cómo meto las ventas de la semana?',
                steps: [
                    'En <b>Resumen por semana</b>, haz clic en la celda <b>Ventas WK</b> de esa semana y escribe la facturación.',
                    'Con eso se calculan el % semanal, el trimestral y el anual.',
                ],
                tags: 'ventas facturación semana porcentaje resumen',
            },
            {
                q: '¿Cuándo se considera fallado un porcentaje?',
                steps: ['Cuando el % trimestral o anual queda fuera del rango indicado encima del resumen (por defecto de −0,40 % a +0,10 %).'],
                tags: 'umbral rango fallado porcentaje límite',
            },
            {
                q: '¿Cómo borro un ajuste (por ejemplo, un duplicado)?',
                steps: [
                    'Activa el <b>modo edición</b> y pulsa <b>Eliminar</b> en su fila.',
                    'A veces el informe recalcula el coste entre exportaciones y un mismo ajuste entra dos veces con importes casi iguales. En ese caso, borra el que sobra.',
                    'Ojo: si el ajuste sigue en un CSV que vuelvas a cargar, reaparecerá.',
                ],
                tags: 'borrar eliminar duplicado repetido modo edición',
            },
            {
                q: 'Tengo el monitor vertical. ¿Hay una vista más estrecha?',
                steps: ['Sí: activa la <b>vista compacta</b>. Oculta Tienda, Ubicación y Adj Cost, y reduce el alto de las filas.'],
                tags: 'compacta monitor vertical estrecha',
            },
        ],
    },
    {
        id: 'procurement',
        page: 'procurement.html',
        title: 'Procurement',
        entries: [
            {
                q: '¿Cómo hago una petición?',
                steps: [
                    'Pulsa <b>Nueva petición</b>.',
                    'Rellena artículo, motivo, quién lo pide y fecha. Opcionalmente, el BoxID, el nº de serie y el proveedor.',
                ],
                tags: 'nueva petición pedir solicitar',
            },
            {
                q: '¿Cómo avanzo el estado de una petición?',
                steps: [
                    'Abre la petición y pulsa el botón del siguiente paso: <b>Autorizado OPS</b>, <b>Marcar en camino</b>, <b>Recibir</b> y <b>Cerrar</b>. El estado pasa por Pedido → Autorizado OPS → Llegando → Recibido → Cerrado.',
                    'Cada cambio pide quién lo hace y una nota opcional, y queda en el historial de la petición.',
                ],
                tags: 'estado autorizado llegando recibido cerrar historial',
            },
            {
                q: '¿Cómo cancelo o registro una petición rechazada?',
                steps: ['En la ficha, pulsa <b>Cancelar / Rechazar</b> y explica el motivo en la nota. Pasa al chip <b>Cancelado</b>.'],
                tags: 'cancelar rechazar rechazada anular',
            },
            {
                q: '¿Por qué algunas peticiones salen en amarillo?',
                steps: ['Llevan 7 días o más en Pedido sin avanzar.'],
                tags: 'amarillo atrasada antigua stale',
            },
        ],
    },
    {
        id: 'training',
        page: 'entrenamiento.html',
        title: 'Entrenamientos',
        entries: [
            {
                q: '¿Cómo registro un entrenamiento?',
                steps: [
                    'Pulsa <b>Añadir registro</b> y rellena la fila directamente en la tabla: fecha, staff, competencia, formador, estado y notas.',
                    'Los nombres de Staff y Formador salen del equipo configurado en <b>Checklist → Equipo</b>.',
                ],
                tags: 'añadir registro formación nuevo',
            },
            {
                q: '¿Qué significan los estados?',
                steps: ['Indican el nivel alcanzado, de menos a más: Pendiente → Nociones → Iniciado → Competente → Avanzado → Experto / Formador.'],
                tags: 'estado nivel competente experto',
            },
            {
                q: '¿Cómo filtro u ordeno la tabla?',
                steps: [
                    'Filtra por Staff, Formador o Competencia. El buscador libre busca en las notas.',
                    'Haz clic en una cabecera para ordenar por esa columna; un segundo clic invierte el orden.',
                ],
                tags: 'filtrar ordenar buscar competencia formador',
            },
            {
                q: '¿Cómo borro un registro?',
                steps: ['Pulsa la <b>×</b> al final de su fila y confirma.'],
                tags: 'borrar eliminar',
            },
        ],
    },
];

(function initGuide() {
    const topbarLeft = document.querySelector('.topbar-left');
    if (!topbarLeft) return;

    const currentPage = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const currentSection = GUIDE_SECTIONS.find(s => s.page === currentPage) || GUIDE_SECTIONS[0];

    // Botón en la barra superior, justo después de "Novedades"
    const btn = document.createElement('button');
    btn.className = 'btn-changelog';
    btn.id = 'btnGuide';
    btn.textContent = 'Guía';
    btn.title = 'Cómo usar la herramienta';
    const changelogBtn = document.getElementById('btnChangelog');
    if (changelogBtn) changelogBtn.after(btn);
    else topbarLeft.appendChild(btn);

    const overlay = document.createElement('div');
    overlay.className = 'changelog-overlay guide-overlay';
    overlay.id = 'guideOverlay';
    overlay.innerHTML = `
        <div class="changelog-panel guide-panel" role="dialog" aria-labelledby="guideTitle">
            <div class="changelog-header">
                <h2 id="guideTitle">Guía de uso</h2>
                <button class="changelog-close" id="guideClose" aria-label="Cerrar">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"/>
                        <line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>
            <div class="guide-tools">
                <input type="search" class="guide-search" id="guideSearch" placeholder="Busca lo que quieras hacer: abandono, llamadas, ventas…" autocomplete="off">
                <div class="guide-chips" id="guideChips"></div>
            </div>
            <div class="changelog-body guide-body" id="guideBody"></div>
        </div>`;
    document.body.appendChild(overlay);

    const search = overlay.querySelector('#guideSearch');
    const chips = overlay.querySelector('#guideChips');
    const body = overlay.querySelector('#guideBody');
    let activeSection = currentSection.id;

    // Sin tildes ni mayúsculas, para que "garantia" encuentre "Garantía"
    const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const stripTags = s => String(s).replace(/<[^>]+>/g, '');
    const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Resalta los términos buscados solo en el texto, sin tocar las etiquetas HTML.
    // Se compara sobre la versión normalizada, carácter a carácter (NFD de una sola
    // letra acentuada mide lo mismo tras quitar la tilde), así se respeta el original.
    function highlight(html, terms) {
        if (!terms.length) return html;
        const re = new RegExp(terms.map(escapeRe).join('|'), 'g');
        return html.split(/(<[^>]+>)/).map(part => {
            if (part.startsWith('<')) return part;
            const n = [...part].map(ch => norm(ch) || ch).join('');
            if (n.length !== part.length) return part;
            let out = '', last = 0, m;
            re.lastIndex = 0;
            while ((m = re.exec(n)) !== null) {
                if (!m[0].length) { re.lastIndex++; continue; }
                out += part.slice(last, m.index) + '<mark>' + part.slice(m.index, m.index + m[0].length) + '</mark>';
                last = m.index + m[0].length;
            }
            return out + part.slice(last);
        }).join('');
    }

    function renderChips() {
        const searching = search.value.trim() !== '';
        chips.innerHTML = GUIDE_SECTIONS.map(s =>
            `<button class="guide-chip ${!searching && s.id === activeSection ? 'active' : ''}" data-section="${s.id}">${s.title}</button>`
        ).join('');
    }

    function entryHtml(e, terms, open, sectionTitle) {
        return `<details class="guide-entry" ${open ? 'open' : ''}>
            <summary>${highlight(e.q, terms)}${sectionTitle ? `<span class="guide-entry-section">${sectionTitle}</span>` : ''}</summary>
            <ol>${e.steps.map(st => `<li>${highlight(st, terms)}</li>`).join('')}</ol>
        </details>`;
    }

    function render() {
        const q = search.value.trim();
        renderChips();
        if (!q) {
            const sec = GUIDE_SECTIONS.find(s => s.id === activeSection) || GUIDE_SECTIONS[0];
            body.innerHTML = sec.entries.map(e => entryHtml(e, [], false, '')).join('');
            return;
        }
        // Todas las palabras deben aparecer (en la pregunta, los pasos o los sinónimos)
        const terms = norm(q).split(/\s+/).filter(Boolean);
        const results = [];
        GUIDE_SECTIONS.forEach(sec => sec.entries.forEach(e => {
            const hay = norm(e.q + ' ' + stripTags(e.steps.join(' ')) + ' ' + (e.tags || '') + ' ' + sec.title);
            if (terms.every(t => hay.includes(t))) results.push({ sec, e });
        }));
        body.innerHTML = results.length
            ? `<p class="guide-count">${results.length} resultado${results.length === 1 ? '' : 's'}</p>` +
              results.map(({ sec, e }) => entryHtml(e, terms, results.length <= 3, sec.title)).join('')
            : `<p class="guide-empty">No hay nada con "${stripTags(q).replace(/[<>&"]/g, '')}". Prueba con otra palabra, por ejemplo el nombre del botón o del estado.</p>`;
    }

    function open() {
        activeSection = currentSection.id;
        search.value = '';
        render();
        overlay.classList.add('open');
        setTimeout(() => search.focus(), 50);
    }

    function close() {
        overlay.classList.remove('open');
    }

    btn.addEventListener('click', open);
    overlay.querySelector('#guideClose').addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    search.addEventListener('input', render);
    chips.addEventListener('click', e => {
        const chip = e.target.closest('.guide-chip');
        if (!chip) return;
        activeSection = chip.getAttribute('data-section');
        search.value = '';
        render();
    });
    // Captura para que Escape cierre la guía antes que los paneles del módulo que haya debajo
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && overlay.classList.contains('open')) {
            e.stopImmediatePropagation();
            close();
        }
    }, true);
})();
