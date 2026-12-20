import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useTienda } from '../../store'
import Paginador from '../../components/Paginador'
import {
  UploadCloud, FileText, CheckCircle, AlertCircle,
  BarChart3, Calendar, Package, RefreshCw,
  Plus, Edit3, Search, ExternalLink, Receipt, Printer, EyeOff, Eye, Trash2, Download, ListChecks, SkipForward, ArrowLeft, X, Save, Table as TableIcon
} from 'lucide-react'
import toast from 'react-hot-toast'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import jsPDF from 'jspdf'
import 'jspdf-autotable'

const estilosImpresion = `
  @media print {
    body * { visibility: hidden; }
    #zona-impresion, #zona-impresion * { visibility: visible; }
    #zona-impresion { position: absolute; left: 0; top: 0; width: 100%; padding: 20px; border: none !important; box-shadow: none !important; }
    .no-print { display: none !important; }
    .solo-print { display: block !important; }
  }
  @media screen {
    .solo-print { display: none !important; }
  }
  @keyframes parpadeo {
    0% { opacity: 1; }
    50% { opacity: 0.6; }
    100% { opacity: 1; }
  }
  .alerta-duplicado {
    animation: parpadeo 2s infinite;
  }
`;

const BuscadorProductos = ({ item, productosDB, onSelect, placeholder = "🔍 Vincular con producto..." }) => {
  const prodVinculado = productosDB.find(p => p.id === item.producto_db_id)
  const [busqueda, setBusqueda] = useState(prodVinculado ? prodVinculado.nombre : '')
  const [mostrarOpciones, setMostrarOpciones] = useState(false)

  useEffect(() => {
    if (item.producto_db_id) {
      const p = productosDB.find(x => x.id === item.producto_db_id)
      if (p) setBusqueda(p.nombre)
    } else {
      setBusqueda('')
    }
  }, [item.producto_db_id, productosDB])

  const filtrados = productosDB.filter(p => p.nombre.toLowerCase().includes(busqueda.toLowerCase()))

  return (
    <div style={{ flex: 1, position: 'relative' }}>
      <input
        type="text"
        placeholder={placeholder}
        value={busqueda}
        onChange={e => { setBusqueda(e.target.value); setMostrarOpciones(true); onSelect(null) }}
        onFocus={() => setMostrarOpciones(true)}
        onBlur={() => setTimeout(() => setMostrarOpciones(false), 200)}
        style={{ width: '100%', fontSize: 13, padding: '6px 8px', border: '1px solid #3b82f655', borderRadius: 4, background: '#3b82f605' }}
      />
      {mostrarOpciones && filtrados.length > 0 && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--fondo)', border: '1px solid var(--borde)', maxHeight: 150, overflowY: 'auto', zIndex: 10, borderRadius: 4, boxShadow: '0 4px 6px rgba(0,0,0,0.3)' }}>
          {filtrados.map(p => (
            <div
              key={p.id}
              onMouseDown={() => { setBusqueda(p.nombre); onSelect(p.id); setMostrarOpciones(false) }}
              style={{ padding: '8px 10px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid var(--borde)' }}
              onMouseEnter={(e) => { e.currentTarget.style.background = '#f59e0b22' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
            >
              <div style={{ fontWeight: 600 }}>{p.nombre}</div>
              <div style={{ fontSize: 10, color: 'var(--texto-suave)' }}>Stock: {p.stock} unid.</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function separarSerieCorrelativo(numeroComprobante = '') {
  const limpio = String(numeroComprobante || '').trim()
  if (!limpio) return { serie: '', correlativo: '' }
  const idx = limpio.indexOf('-')
  if (idx === -1) return { serie: '', correlativo: limpio }
  return {
    serie: limpio.slice(0, idx).trim(),
    correlativo: limpio.slice(idx + 1).trim(),
  }
}

export default function AdminCompras() {
  const { tiendaActual } = useTienda()
  const esMiller = tiendaActual === 'miller'

  // Tabs: 'registro' | 'historial' | 'tablas' | 'analisis'
  const [tabActual, setTabActual] = useState('registro')
  const [cargando, setCargando] = useState(false)

  const [productosDB, setProductosDB] = useState([])
  const [comprasHistorial, setComprasHistorial] = useState([])

  // Paginador (50 por defecto)
  const [paginaActual, setPaginaActual] = useState(1)
  const [itemsPorPagina, setItemsPorPagina] = useState(50)

  // Estados Registro y Lotes
  const [modoIngreso, setModoIngreso] = useState(null)
  const [pdfUrl, setPdfUrl] = useState('')
  const [procesandoPdf, setProcesandoPdf] = useState(false)
  const [colaArchivos, setColaArchivos] = useState([])
  const [indiceCola, setIndiceCola] = useState(0)
  const [isDragging, setIsDragging] = useState(false)

  const [datosFactura, setDatosFactura] = useState({
    proveedor: '', ruc: '', tipo_comprobante: 'Factura', numero_comprobante: '',
    fecha: new Date().toISOString().split('T')[0],
    subtotal: 0, igv: 0, otros_cargos: 0, total: 0, enlace_drive: '', items: []
  })

  const [filtroDoc, setFiltroDoc] = useState('Todos')
  const [busquedaHistorial, setBusquedaHistorial] = useState('')
  const [compraExpandida, setCompraExpandida] = useState(null)
  const [ocultarAlmacen, setOcultarAlmacen] = useState(false)

  const [busquedaAnalisis, setBusquedaAnalisis] = useState('')
  const [mesTabla, setMesTabla] = useState(() => new Date().toISOString().slice(0, 7))
  const [busquedaTabla, setBusquedaTabla] = useState('')
  const [desde, setDesde] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0]
  })
  const [hasta, setHasta] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().split('T')[0]
  })

  const [modalEdicion, setModalEdicion] = useState(false)
  const [compraOriginal, setCompraOriginal] = useState(null)
  const [datosEdicion, setDatosEdicion] = useState(null)

  useEffect(() => {
    const borrador = localStorage.getItem('borradorCompras')
    if (borrador) {
      try {
        const guardado = JSON.parse(borrador)
        if (guardado.modoIngreso) setModoIngreso(guardado.modoIngreso)
        if (guardado.datosFactura) setDatosFactura(guardado.datosFactura)
      } catch (e) {}
    }
  }, [])

  useEffect(() => {
    if (modoIngreso && colaArchivos.length === 0) {
      localStorage.setItem('borradorCompras', JSON.stringify({ modoIngreso, datosFactura }))
    }
  }, [datosFactura, modoIngreso, colaArchivos])

  useEffect(() => {
    setPaginaActual(1)
    cargarProductos()
    cargarHistorial()
  }, [desde, hasta, tiendaActual])

  async function cargarProductos() {
    const { data } = await supabase.from('productos').select('*').order('nombre')
    setProductosDB((data || []).filter(p => (p.tienda || 'richard') === tiendaActual))
  }

  async function cargarHistorial() {
    setCargando(true)
    const { data } = await supabase
      .from('compras')
      .select('*, compra_items(*, productos(*))')
      .gte('fecha_compra', desde + 'T00:00:00')
      .lte('fecha_compra', hasta + 'T23:59:59')
      .order('fecha_compra', { ascending: false })
    setComprasHistorial((data || []).filter(c => (c.tienda || 'richard') === tiendaActual))
    setCargando(false)
  }

  function seleccionarMesTabla(ym) {
    setMesTabla(ym)
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return
    const [anio, mes] = ym.split('-').map(Number)
    const inicio = `${anio}-${String(mes).padStart(2, '0')}-01`
    const ultimoDia = new Date(anio, mes, 0).getDate()
    const fin = `${anio}-${String(mes).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`
    setDesde(inicio)
    setHasta(fin)
    setCompraExpandida(null)
  }

  // --- DRAG & DROP Y LOTES ---
  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true) }
  const handleDragLeave = () => { setIsDragging(false) }
  const handleDrop = async (e) => {
    e.preventDefault()
    setIsDragging(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files)
      setModoIngreso('ia')
      setColaArchivos(files)
      setIndiceCola(0)
      await procesarDocumentoConGemini(files[0])
    }
  }

  const convertirPdfABase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = (error) => reject(error)
  })

  const handleSubirVariosPDF = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    setModoIngreso('ia')
    setColaArchivos(files)
    setIndiceCola(0)
    await procesarDocumentoConGemini(files[0])
  }

  const saltarAlSiguienteDocumento = async () => {
    if (indiceCola + 1 < colaArchivos.length) {
      const nextIndex = indiceCola + 1
      setIndiceCola(nextIndex)
      await procesarDocumentoConGemini(colaArchivos[nextIndex])
    } else {
      setColaArchivos([])
      setIndiceCola(0)
      resetearIngreso()
      toast.success('¡Todos los documentos en cola fueron procesados!')
    }
  }

  const iniciarModoManual = () => {
    setPdfUrl('')
    setModoIngreso('manual')
    setColaArchivos([])
    setDatosFactura({
      proveedor: '', ruc: '', tipo_comprobante: 'Factura', numero_comprobante: '',
      fecha: new Date().toISOString().split('T')[0],
      subtotal: 0, igv: 0, otros_cargos: 0, total: 0, enlace_drive: '',
      items: [{ id_temp: Date.now(), nombreOriginal: '', cantidad: '', precio_total_linea: 0, producto_db_id: null, estado: 'pendiente' }]
    })
  }

  const resetearIngreso = () => {
    setModoIngreso(null)
    setPdfUrl('')
    setColaArchivos([])
    localStorage.removeItem('borradorCompras')
    setDatosFactura({
      proveedor: '', ruc: '', tipo_comprobante: 'Factura', numero_comprobante: '',
      fecha: new Date().toISOString().split('T')[0],
      subtotal: 0, igv: 0, otros_cargos: 0, total: 0, enlace_drive: '', items: []
    })
  }

  const autoVincularProducto = (nombreOriginalIA) => {
    for (const compra of comprasHistorial) {
      const matchHistorial = compra.compra_items?.find(i => i.nombre_original?.toLowerCase() === nombreOriginalIA.toLowerCase())
      if (matchHistorial && matchHistorial.producto_id) return matchHistorial.producto_id
    }
    const palabras = String(nombreOriginalIA || '').toLowerCase().split(' ')
    const coincidenciaParcial = productosDB.find(p => {
      const nombreDB = p.nombre.toLowerCase()
      return nombreDB.includes(nombreOriginalIA.toLowerCase()) ||
        nombreOriginalIA.toLowerCase().includes(nombreDB) ||
        palabras.some(pal => pal.length > 3 && nombreDB.includes(pal))
    })
    return coincidenciaParcial ? coincidenciaParcial.id : null
  }

  const procesarDocumentoConGemini = async (file) => {
    setProcesandoPdf(true)
    setPdfUrl(URL.createObjectURL(file))
    try {
      const apiKey = import.meta.env.VITE_GEMINI_API_KEY
      if (!apiKey) throw new Error('No API Key configurada.')

      const base64Pdf = await convertirPdfABase64(file)
      const mimeType = file.type === 'application/pdf' ? 'application/pdf' : file.type

      const prompt = `Analiza detenidamente este comprobante. REGLAS: 1. Convierte docenas a unidades. 2. Extrae PRECIO TOTAL PAGADO POR LÍNEA. Extrae JSON plano sin formato markdown extra: {"proveedor": "Nombre", "ruc": "RUC", "tipo_comprobante": "Factura o Boleta", "numero_comprobante": "Serie-Corr", "fecha": "YYYY-MM-DD", "subtotal": 0, "igv": 0, "otros_cargos": 0, "total": 0, "items": [{"nombreOriginal": "Desc exacta del recibo", "cantidad": 1, "precio_total_linea": 0}]}`

      const requestConfig = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: base64Pdf } }, { text: prompt }] }] })
      }

      let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`, requestConfig)
      if (!response.ok) {
        if (response.status === 429) throw new Error('⏳ Límite de Google superado. Espera 20 segundos.')
        response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`, requestConfig)
      }
      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error?.message || `Código HTTP: ${response.status}`)
      }

      const data = await response.json()
      const textoRespuesta = data.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const jsonLimpio = textoRespuesta.replace(/```json/gi, '').replace(/```/g, '').trim()
      const resultado = JSON.parse(jsonLimpio)

      const itemsProcesados = (resultado.items || []).map(item => {
        const idVinculado = autoVincularProducto(item.nombreOriginal || '')
        return {
          id_temp: Date.now() + Math.random(),
          nombreOriginal: item.nombreOriginal || '',
          cantidad: item.cantidad !== undefined ? Number(item.cantidad) : 1,
          precio_total_linea: Number(item.precio_total_linea) || 0,
          producto_db_id: idVinculado,
          estado: idVinculado ? 'vinculado' : 'pendiente'
        }
      })

      setDatosFactura({
        proveedor: resultado.proveedor || '',
        ruc: resultado.ruc || '',
        tipo_comprobante: resultado.tipo_comprobante || 'Factura',
        numero_comprobante: resultado.numero_comprobante || '',
        fecha: resultado.fecha || new Date().toISOString().split('T')[0],
        subtotal: Number(resultado.subtotal) || 0,
        igv: Number(resultado.igv) || 0,
        otros_cargos: Number(resultado.otros_cargos) || 0,
        total: Number(resultado.total) || 0,
        enlace_drive: '',
        items: itemsProcesados
      })
      toast.success('Documento analizado listo para verificar.')
    } catch (error) {
      toast.error('Error IA: ' + error.message, { duration: 6000 })
    } finally {
      setProcesandoPdf(false)
    }
  }

  const agregarFilaManual = () => setDatosFactura(prev => ({
    ...prev,
    items: [...prev.items, { id_temp: Date.now(), nombreOriginal: '', cantidad: '', precio_total_linea: 0, producto_db_id: null, estado: 'pendiente' }]
  }))

  const quitarFila = (idTemp) => setDatosFactura(prev => {
    const n = prev.items.filter(i => i.id_temp !== idTemp)
    const s = n.reduce((acc, i) => acc + Number(i.precio_total_linea || 0), 0)
    const t = s + Number(prev.igv || 0) + Number(prev.otros_cargos || 0)
    return { ...prev, items: n, subtotal: s, total: t }
  })

  const emparejarProducto = (idTemp, idDB) => setDatosFactura(prev => ({
    ...prev,
    items: prev.items.map(i => {
      if (i.id_temp !== idTemp) return i
      const prod = productosDB.find(p => p.id === idDB)
      return {
        ...i,
        producto_db_id: idDB,
        estado: idDB ? 'vinculado' : 'pendiente',
        nombreOriginal: i.nombreOriginal || (prod ? prod.nombre : '')
      }
    })
  }))

  const cambiarDatoItem = (idTemp, c, v) => setDatosFactura(prev => {
    const n = prev.items.map(i => i.id_temp === idTemp ? { ...i, [c]: v } : i)
    if (c === 'precio_total_linea') {
      const s = n.reduce((acc, i) => acc + Number(i.precio_total_linea || 0), 0)
      const t = s + Number(prev.igv || 0) + Number(prev.otros_cargos || 0)
      return { ...prev, items: n, subtotal: s, total: t }
    }
    return { ...prev, items: n }
  })

  const cambiarDatoFactura = (c, v) => setDatosFactura(prev => {
    const n = { ...prev, [c]: v }
    if (['igv', 'otros_cargos', 'subtotal'].includes(c)) {
      n.total = Number(n.subtotal || 0) + Number(n.igv || 0) + Number(n.otros_cargos || 0)
    }
    return n
  })

  const fechaFactura = new Date(datosFactura.fecha)
  const fechaHace3Meses = new Date()
  fechaHace3Meses.setMonth(fechaHace3Meses.getMonth() - 3)
  const esAntiguo = fechaFactura < fechaHace3Meses

  const esDuplicadoActual = Boolean(
    datosFactura.ruc && datosFactura.ruc.trim() !== '' &&
    datosFactura.numero_comprobante && datosFactura.numero_comprobante.trim() !== '' &&
    datosFactura.numero_comprobante !== 'S/N' &&
    comprasHistorial.some(c => c.ruc === datosFactura.ruc && c.numero_comprobante === datosFactura.numero_comprobante)
  )

  const guardarCompra = async () => {
    if (!datosFactura.proveedor) return toast.error('Falta proveedor')
    if (esDuplicadoActual && !window.confirm('ADVERTENCIA: Ya existe un comprobante con ese RUC y número. ¿Registrar de nuevo?')) return

    setCargando(true)
    try {
      const payloadCompra = {
        tienda: 'richard',
        empresa: datosFactura.proveedor,
        ruc: datosFactura.ruc || '00000000000',
        tipo_comprobante: datosFactura.tipo_comprobante,
        subtotal: datosFactura.subtotal,
        igv: datosFactura.igv,
        otros_cargos: datosFactura.otros_cargos,
        total: datosFactura.total,
        fecha_compra: datosFactura.fecha,
        numero_comprobante: datosFactura.numero_comprobante || 'S/N',
        enlace_drive: datosFactura.enlace_drive || null
      }
      const { data: compraData, error: errCompra } = await supabase.from('compras').insert(payloadCompra).select().single()
      if (errCompra) throw errCompra

      const sumaLineas = datosFactura.items.reduce((acc, i) => acc + (Number(i.precio_total_linea) || 0), 0) || 1
      const factor = datosFactura.total > 0 ? (Number(datosFactura.total) / sumaLineas) : 1

      const itemsAInsertar = datosFactura.items.map(item => {
        const qty = Number(item.cantidad) || 0
        const costoTotal = Number(item.precio_total_linea) * factor
        const unitario = qty > 0 ? (costoTotal / qty) : 0
        return {
          compra_id: compraData.id,
          producto_id: item.producto_db_id || null,
          nombre_original: item.nombreOriginal || (item.producto_db_id ? productosDB.find(p => p.id === item.producto_db_id)?.nombre : 'Item Manual'),
          cantidad: qty,
          precio_unitario: unitario,
          subtotal: costoTotal
        }
      })

      const { error: errItems } = await supabase.from('compra_items').insert(itemsAInsertar)
      if (errItems) throw new Error(`Error en los productos: ${errItems.message}`)

      for (const item of itemsAInsertar) {
        if (item.producto_id && item.cantidad > 0) {
          const prodDB = productosDB.find(p => p.id === item.producto_id)
          if (prodDB) await supabase.from('productos').update({ stock: prodDB.stock + item.cantidad }).eq('id', prodDB.id)
        }
      }

      toast.success('Compra registrada y stock actualizado')
      if (colaArchivos.length > 1 && indiceCola + 1 < colaArchivos.length) {
        await saltarAlSiguienteDocumento()
      } else {
        resetearIngreso()
        await cargarHistorial()
        await cargarProductos()
        setTabActual('historial')
      }
    } catch (error) {
      toast.error('Error al guardar: ' + error.message)
    } finally {
      setCargando(false)
    }
  }

  const eliminarCompra = async (id) => {
    if (!window.confirm('¿ELIMINAR esta compra? Se restarán los productos y se borrará del historial.')) return
    setCargando(true)
    try {
      const c = comprasHistorial.find(x => x.id === id)
      if (c?.compra_items) {
        for (const i of c.compra_items) {
          if (i.producto_id && Number(i.cantidad) > 0) {
            const { data: dbProd } = await supabase.from('productos').select('stock').eq('id', i.producto_id).single()
            if (dbProd) await supabase.from('productos').update({ stock: Math.max(0, dbProd.stock - Number(i.cantidad)) }).eq('id', i.producto_id)
          }
        }
      }
      await supabase.from('compra_items').delete().eq('compra_id', id)
      await supabase.from('compras').delete().eq('id', id)
      toast.success('Compra eliminada')
      setCompraExpandida(null)
      await cargarHistorial()
      await cargarProductos()
    } catch (error) {
      toast.error('Error: ' + error.message)
    } finally {
      setCargando(false)
    }
  }

  const abrirEdicion = (compra) => {
    setCompraOriginal(compra)
    setDatosEdicion({
      id: compra.id,
      proveedor: compra.empresa || '',
      ruc: compra.ruc || '',
      tipo_comprobante: compra.tipo_comprobante || 'Factura',
      numero_comprobante: compra.numero_comprobante || '',
      fecha: compra.fecha_compra || '',
      subtotal: compra.subtotal || 0,
      igv: compra.igv || 0,
      otros_cargos: compra.otros_cargos || 0,
      total: compra.total || 0,
      enlace_drive: compra.enlace_drive || '',
      items: (compra.compra_items || []).map(i => ({
        id_temp: i.id || Date.now() + Math.random(),
        nombreOriginal: i.nombre_original || '',
        cantidad: i.cantidad,
        precio_total_linea: i.subtotal || 0,
        producto_db_id: i.producto_id,
        estado: i.producto_id ? 'vinculado' : 'pendiente'
      }))
    })
    setModalEdicion(true)
  }

  const cambiarDatoEdicion = (c, v) => setDatosEdicion(prev => {
    const n = { ...prev, [c]: v }
    if (['igv', 'otros_cargos', 'subtotal'].includes(c)) {
      n.total = Number(n.subtotal || 0) + Number(n.igv || 0) + Number(n.otros_cargos || 0)
    }
    return n
  })

  const cambiarDatoItemEdicion = (idTemp, c, v) => setDatosEdicion(prev => {
    const n = prev.items.map(i => i.id_temp === idTemp ? { ...i, [c]: v } : i)
    if (c === 'precio_total_linea') {
      const s = n.reduce((acc, i) => acc + Number(i.precio_total_linea || 0), 0)
      const t = s + Number(prev.igv || 0) + Number(prev.otros_cargos || 0)
      return { ...prev, items: n, subtotal: s, total: t }
    }
    return { ...prev, items: n }
  })

  const emparejarProductoEdicion = (idTemp, idDB) => setDatosEdicion(prev => ({
    ...prev,
    items: prev.items.map(i => {
      if (i.id_temp !== idTemp) return i
      const prod = productosDB.find(p => p.id === idDB)
      return {
        ...i,
        producto_db_id: idDB,
        estado: idDB ? 'vinculado' : 'pendiente',
        nombreOriginal: i.nombreOriginal || (prod ? prod.nombre : '')
      }
    })
  }))

  const agregarFilaEdicion = () => setDatosEdicion(prev => ({
    ...prev,
    items: [...prev.items, { id_temp: Date.now(), nombreOriginal: '', cantidad: '', precio_total_linea: 0, producto_db_id: null, estado: 'pendiente' }]
  }))

  const quitarFilaEdicion = (idTemp) => setDatosEdicion(prev => {
    const n = prev.items.filter(i => i.id_temp !== idTemp)
    const s = n.reduce((acc, i) => acc + Number(i.precio_total_linea || 0), 0)
    const t = s + Number(prev.igv || 0) + Number(prev.otros_cargos || 0)
    return { ...prev, items: n, subtotal: s, total: t }
  })

  const guardarEdicion = async () => {
    if (!datosEdicion.proveedor) return toast.error('Falta proveedor')
    setCargando(true)
    try {
      for (const old of compraOriginal.compra_items || []) {
        if (old.producto_id && Number(old.cantidad) > 0) {
          const { data: pData } = await supabase.from('productos').select('stock').eq('id', old.producto_id).single()
          if (pData) await supabase.from('productos').update({ stock: Math.max(0, pData.stock - Number(old.cantidad)) }).eq('id', old.producto_id)
        }
      }

      await supabase.from('compra_items').delete().eq('compra_id', compraOriginal.id)

      const payloadUpdate = {
        empresa: datosEdicion.proveedor,
        ruc: datosEdicion.ruc || '00000000000',
        tipo_comprobante: datosEdicion.tipo_comprobante,
        subtotal: datosEdicion.subtotal,
        igv: datosEdicion.igv,
        otros_cargos: datosEdicion.otros_cargos,
        total: datosEdicion.total,
        fecha_compra: datosEdicion.fecha,
        numero_comprobante: datosEdicion.numero_comprobante || 'S/N',
        enlace_drive: datosEdicion.enlace_drive || null
      }
      await supabase.from('compras').update(payloadUpdate).eq('id', compraOriginal.id)

      const sumaLineas = datosEdicion.items.reduce((acc, i) => acc + (Number(i.precio_total_linea) || 0), 0) || 1
      const factor = datosEdicion.total > 0 ? (Number(datosEdicion.total) / sumaLineas) : 1

      const itemsAInsertar = datosEdicion.items.map(item => {
        const qty = Number(item.cantidad) || 0
        const costoTotal = Number(item.precio_total_linea) * factor
        const unitario = qty > 0 ? (costoTotal / qty) : 0
        return {
          compra_id: compraOriginal.id,
          producto_id: item.producto_db_id || null,
          nombre_original: item.nombreOriginal || (item.producto_db_id ? productosDB.find(p => p.id === item.producto_db_id)?.nombre : 'Item Editado'),
          cantidad: qty,
          precio_unitario: unitario,
          subtotal: costoTotal
        }
      })

      const { error: errItems } = await supabase.from('compra_items').insert(itemsAInsertar)
      if (errItems) throw new Error(`Error al editar ítems: ${errItems.message}`)

      for (const item of itemsAInsertar) {
        if (item.producto_id && item.cantidad > 0) {
          const { data: pData } = await supabase.from('productos').select('stock').eq('id', item.producto_id).single()
          if (pData) await supabase.from('productos').update({ stock: pData.stock + item.cantidad }).eq('id', item.producto_id)
        }
      }

      toast.success('Compra actualizada y stock corregido')
      setModalEdicion(false)
      await cargarHistorial()
      await cargarProductos()
    } catch (e) {
      toast.error('Error al editar: ' + e.message)
    } finally {
      setCargando(false)
    }
  }

  const subsanarPendiente = async (compraId, itemId, productoId, cantidad) => {
    if (!productoId) return
    if (!window.confirm('¿Vincular este producto pendiente al almacén?')) return
    setCargando(true)
    try {
      await supabase.from('compra_items').update({ producto_id: productoId }).eq('id', itemId)
      const prod = productosDB.find(p => p.id === productoId)
      const cant = Number(cantidad) || 0
      if (prod && cant > 0) {
        await supabase.from('productos').update({ stock: prod.stock + cant }).eq('id', productoId)
      }
      toast.success('Producto vinculado')
      await cargarHistorial()
      await cargarProductos()
    } catch (error) {
      toast.error('Error al vincular: ' + error.message)
    } finally {
      setCargando(false)
    }
  }

  const comprasFiltradasHistorial = comprasHistorial.filter(c => {
    if (filtroDoc !== 'Todos') {
      const tipo = c.tipo_comprobante || 'Factura'
      if (tipo !== filtroDoc) return false
    }
    if (!busquedaHistorial) return true
    const t = busquedaHistorial.toLowerCase()
    return (c.empresa || '').toLowerCase().includes(t) ||
      (c.ruc || '').toLowerCase().includes(t) ||
      (c.numero_comprobante || '').toLowerCase().includes(t) ||
      String(c.total || '').includes(t) ||
      c.compra_items?.some(i => (i.nombre_original || '').toLowerCase().includes(t) || (i.productos?.nombre || '').toLowerCase().includes(t))
  })

  const limiteValido = Math.max(1, Number(itemsPorPagina) || 50)
  const comprasPaginadasHistorial = comprasFiltradasHistorial.slice((paginaActual - 1) * limiteValido, paginaActual * limiteValido)

  // Filas tipo SUNAT / SIRE para la pestaña Tablas
  const filasTablaSunat = comprasHistorial.filter(c => {
    if (!busquedaTabla.trim()) return true
    const t = busquedaTabla.toLowerCase()
    return (c.empresa || '').toLowerCase().includes(t) ||
      (c.ruc || '').toLowerCase().includes(t) ||
      (c.numero_comprobante || '').toLowerCase().includes(t)
  })

  const totalesSunat = filasTablaSunat.reduce((acc, c) => {
    const base = Number(c.subtotal || 0)
    const igv = Number(c.igv || 0)
    const otros = Number(c.otros_cargos || 0)
    const total = Number(c.total || 0)
    const noGrav = Math.max(0, total - base - igv - otros)
    acc.base += base
    acc.igv += igv
    acc.noGrav += noGrav
    acc.otros += otros
    acc.total += total
    return acc
  }, { base: 0, igv: 0, noGrav: 0, otros: 0, total: 0 })

  const exportarTablaSunatCSV = () => {
    if (filasTablaSunat.length === 0) return toast.error('No hay filas para exportar')
    const headers = ['Fecha Emision', 'Tipo CP', 'Serie', 'Numero', 'RUC', 'Razon Social', 'BI Gravado', 'IGV', 'No Gravado', 'Otros Cargos', 'Total CP', 'Moneda', 'Link Drive']
    const rows = filasTablaSunat.map(c => {
      const { serie, correlativo } = separarSerieCorrelativo(c.numero_comprobante)
      const base = Number(c.subtotal || 0)
      const igv = Number(c.igv || 0)
      const otros = Number(c.otros_cargos || 0)
      const total = Number(c.total || 0)
      const noGrav = Math.max(0, total - base - igv - otros)
      return [
        c.fecha_compra,
        c.tipo_comprobante || 'Factura',
        serie,
        correlativo,
        c.ruc || '',
        c.empresa || '',
        base.toFixed(2),
        igv.toFixed(2),
        noGrav.toFixed(2),
        otros.toFixed(2),
        total.toFixed(2),
        'PEN',
        c.enlace_drive || ''
      ]
    })
    const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `compras_sunat_${mesTabla || 'periodo'}.csv`
    a.click()
    toast.success('CSV SUNAT exportado')
  }

  const exportarTXT = () => {
    let contenido = `HISTORIAL DE COMPRAS (DETALLADO)\nFiltro: ${filtroDoc} | Desde: ${desde} - Hasta: ${hasta}\n\n`
    comprasFiltradasHistorial.forEach(c => {
      contenido += `========================================================================\n`
      contenido += `FECHA: ${c.fecha_compra} | TIPO: ${c.tipo_comprobante || 'Factura'} | PROVEEDOR: ${c.empresa}\n`
      contenido += `RUC: ${c.ruc} | COMPROBANTE: ${c.numero_comprobante} | TOTAL PAGADO: S/ ${Number(c.total).toFixed(2)}\n`
      if (c.enlace_drive) contenido += `DRIVE: ${c.enlace_drive}\n`
      contenido += `--- DETALLE DE PRODUCTOS ---\n`
      ;(c.compra_items || []).forEach(i => {
        const prodAlmacen = i.productos ? i.productos.nombre : 'PENDIENTE (NO VINCULADO)'
        contenido += `  • Cant: ${i.cantidad} | ${i.nombre_original} -> ${prodAlmacen} | Subtotal: S/ ${Number(i.subtotal).toFixed(2)}\n`
      })
    })
    const blob = new Blob([contenido], { type: 'text/plain' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'historial_compras_detallado.txt'
    link.click()
  }

  const exportarCSV = () => {
    let contenido = `Fecha Compra,Tipo,Proveedor,RUC,Nro Comprobante,Total Compra,Cant,Descripcion Original Boleta,Producto en Almacen,Precio Unitario,Subtotal Producto,Enlace Drive\n`
    comprasFiltradasHistorial.forEach(c => {
      if (c.compra_items?.length) {
        c.compra_items.forEach(i => {
          const prodAlmacen = i.productos ? i.productos.nombre : 'Pendiente'
          contenido += `"${c.fecha_compra}","${c.tipo_comprobante || 'Factura'}","${c.empresa}","${c.ruc}","${c.numero_comprobante}",${Number(c.total).toFixed(2)},${i.cantidad},"${i.nombre_original}","${prodAlmacen}",${Number(i.precio_unitario).toFixed(4)},${Number(i.subtotal).toFixed(2)},"${c.enlace_drive || ''}"\n`
        })
      } else {
        contenido += `"${c.fecha_compra}","${c.tipo_comprobante || 'Factura'}","${c.empresa}","${c.ruc}","${c.numero_comprobante}",${Number(c.total).toFixed(2)},,,,,,"${c.enlace_drive || ''}"\n`
      }
    })
    const blob = new Blob(['\uFEFF' + contenido], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'historial_compras_detallado.csv'
    link.click()
  }

  const exportarPDF = () => {
    const doc = new jsPDF('landscape')
    doc.text(`Historial de Compras Detallado (${filtroDoc})`, 14, 15)
    doc.setFontSize(10)
    doc.text(`Desde: ${desde} - Hasta: ${hasta}`, 14, 22)
    const tableData = []
    comprasFiltradasHistorial.forEach(c => {
      tableData.push([{
        content: `COMPRA: ${c.fecha_compra} | ${c.tipo_comprobante || 'Factura'}: ${c.numero_comprobante} | ${c.empresa} (RUC: ${c.ruc}) | TOTAL: S/ ${Number(c.total).toFixed(2)}`,
        colSpan: 5,
        styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: [0, 0, 0] }
      }])
      ;(c.compra_items || []).forEach(i => {
        tableData.push([
          String(i.cantidad),
          i.nombre_original,
          i.productos ? i.productos.nombre : 'Pendiente',
          `S/ ${Number(i.precio_unitario).toFixed(4)}`,
          `S/ ${Number(i.subtotal).toFixed(2)}`
        ])
      })
    })
    doc.autoTable({
      head: [['Cant', 'Descripción Original', 'Almacén', 'P. Unitario', 'Subtotal']],
      body: tableData,
      startY: 28,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2 }
    })
    doc.save('historial_compras_detallado.pdf')
  }

  // Análisis (restaurado completo)
  let gastoTotal = 0
  let productosComprados = 0
  const productosStats = {}
  const comprasPorDia = {}

  comprasFiltradasHistorial.forEach(c => {
    const dia = c.fecha_compra
    comprasPorDia[dia] = (comprasPorDia[dia] || 0) + Number(c.total || 0)

    c.compra_items?.forEach(i => {
      const p = i.productos
      if (!p) return
      if (busquedaAnalisis && !p.nombre.toLowerCase().includes(busquedaAnalisis.toLowerCase())) return
      const cant = Number(i.cantidad || 0)
      if (cant === 0) return
      const gasto = cant * Number(i.precio_unitario || 0)
      productosComprados += cant
      gastoTotal += gasto
      if (!productosStats[i.producto_id]) {
        productosStats[i.producto_id] = { id: i.producto_id, nombre: p.nombre, cantidad: 0, gasto: 0 }
      }
      productosStats[i.producto_id].cantidad += cant
      productosStats[i.producto_id].gasto += gasto
    })
  })

  const dias = Math.max(1, Math.ceil((new Date(hasta + 'T23:59:59') - new Date(desde + 'T00:00:00')) / 86400000))
  const promedioGastoDiario = gastoTotal / dias
  const statsArray = Object.values(productosStats).map(p => ({ ...p, costoPromedio: p.cantidad > 0 ? p.gasto / p.cantidad : 0 }))
  const chartDiasData = Object.keys(comprasPorDia).map(k => ({ Fecha: k, Inversión: parseFloat(comprasPorDia[k].toFixed(2)) })).sort((a, b) => a.Fecha.localeCompare(b.Fecha))
  const chartData = [...statsArray].sort((a, b) => b.gasto - a.gasto).slice(0, 10).map(p => ({ name: p.nombre.slice(0, 15) + '...', Inversión: parseFloat(p.gasto.toFixed(2)), Unidades: p.cantidad }))
  const topComprados = [...statsArray].sort((a, b) => b.cantidad - a.cantidad).slice(0, 5)
  const menosComprados = [...statsArray].sort((a, b) => a.cantidad - b.cantidad).slice(0, 5)

  const compraActiva = comprasHistorial.find(c => c.id === compraExpandida)
  const fechaCompraActiva = compraActiva ? new Date(compraActiva.fecha_compra) : new Date()
  const fechaHace3MesesActiva = new Date()
  fechaHace3MesesActiva.setMonth(fechaHace3MesesActiva.getMonth() - 3)
  const esActivaAntigua = fechaCompraActiva < fechaHace3MesesActiva

  return (
    <div>
      <style>{estilosImpresion}</style>
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <h1 style={{ fontFamily: 'var(--fuente-display)', fontSize: 24, fontWeight: 800 }}>
          Gestión de Compras<span style={{ color: 'var(--naranja)' }}>.</span>
        </h1>
        <div style={{ display: 'flex', background: 'var(--fondo)', padding: 4, borderRadius: 8, gap: 4, flexWrap: 'wrap' }}>
          <button onClick={() => setTabActual('registro')} className={tabActual === 'registro' ? 'btn-primary' : 'btn-ghost'} style={{ fontSize: 13, padding: '6px 12px' }}>
            <UploadCloud size={16} /> Registro / Cola
          </button>
          <button onClick={() => setTabActual('historial')} className={tabActual === 'historial' ? 'btn-primary' : 'btn-ghost'} style={{ fontSize: 13, padding: '6px 12px' }}>
            <FileText size={16} /> Historial
          </button>
          <button onClick={() => setTabActual('tablas')} className={tabActual === 'tablas' ? 'btn-primary' : 'btn-ghost'} style={{ fontSize: 13, padding: '6px 12px' }}>
            <TableIcon size={16} /> Tablas
          </button>
          <button onClick={() => setTabActual('analisis')} className={tabActual === 'analisis' ? 'btn-primary' : 'btn-ghost'} style={{ fontSize: 13, padding: '6px 12px' }}>
            <BarChart3 size={16} /> Análisis
          </button>
        </div>
      </div>

      {/* -------------------- TAB REGISTRO / COLA -------------------- */}
      {tabActual === 'registro' && (
        <div className="no-print" style={{ display: 'grid', gridTemplateColumns: modoIngreso === 'ia' ? '1fr 1fr' : '1fr', gap: 20, minHeight: 'calc(100vh - 120px)' }}>
          {!modoIngreso && (
            <div style={{ display: 'flex', gap: 20, justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}>
              <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 16 }}>Bandeja de Subida (Arrastra o Selecciona)</h2>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', justifyContent: 'center' }}>
                <div
                  className="card"
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => document.getElementById('file-upload').click()}
                  style={{ width: 300, textAlign: 'center', cursor: 'pointer', padding: 40, border: isDragging ? '2px dashed var(--naranja)' : '2px dashed transparent', background: isDragging ? '#f59e0b10' : 'var(--fondo)' }}
                >
                  <UploadCloud size={48} style={{ margin: '0 auto 16px', color: 'var(--naranja)' }} />
                  <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Escanear Comprobantes</h3>
                  <p style={{ fontSize: 11, color: 'var(--texto-suave)' }}>Arrastra tus PDFs aquí o haz clic para seleccionar archivos.</p>
                  <input id="file-upload" type="file" multiple accept="application/pdf,image/*" style={{ display: 'none' }} onChange={handleSubirVariosPDF} />
                </div>
                <div className="card" style={{ width: 300, textAlign: 'center', cursor: 'pointer', padding: 40, border: '2px dashed transparent' }} onClick={iniciarModoManual}>
                  <Edit3 size={48} style={{ margin: '0 auto 16px', color: '#10b981' }} />
                  <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Ingreso Manual Único</h3>
                </div>
              </div>
            </div>
          )}

          {modoIngreso === 'ia' && (
            <div style={{ position: 'sticky', top: 20, height: 'calc(100vh - 40px)', display: 'flex', flexDirection: 'column' }}>
              <div className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', flex: 1 }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--borde)', background: 'var(--fondo)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700 }}>
                    {colaArchivos.length > 1 ? `En cola: ${indiceCola + 1} de ${colaArchivos.length}` : 'Documento Adjunto'}
                  </h3>
                  <button onClick={resetearIngreso} className="btn-ghost" style={{ padding: '4px 12px', fontSize: 12, color: '#D00' }}>Cancelar Todo</button>
                </div>
                <div style={{ flex: 1, background: '#525659', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {pdfUrl ? <iframe src={pdfUrl} width="100%" height="100%" style={{ border: 'none' }} title="Vista" /> : <p style={{ color: '#fff', fontSize: 12 }}>Vista previa no disponible</p>}
                </div>
              </div>
            </div>
          )}

          {modoIngreso && (
            <div className="card" style={{ padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', margin: modoIngreso === 'manual' ? '0 auto' : 0, maxWidth: modoIngreso === 'manual' ? 700 : '100%', width: '100%' }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--borde)', background: 'var(--fondo)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                  Formulario {colaArchivos.length > 1 ? '(Lote a Verificar)' : 'Autoguardado'} {procesandoPdf && <span className="spinner" style={{ width: 14, height: 14 }} />}
                </h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  {colaArchivos.length > 1 && indiceCola + 1 < colaArchivos.length && (
                    <button onClick={saltarAlSiguienteDocumento} className="btn-ghost" style={{ padding: '4px 12px', fontSize: 12, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <SkipForward size={14} /> Saltar este doc
                    </button>
                  )}
                  <button onClick={resetearIngreso} className="btn-ghost" style={{ padding: '4px 12px', fontSize: 12, color: '#D00', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <ArrowLeft size={14} /> Cancelar / Volver
                  </button>
                </div>
              </div>

              <div style={{ flex: 1, padding: 20 }}>
                {esDuplicadoActual && (
                  <div className="alerta-duplicado" style={{ background: '#fee2e2', color: '#b91c1c', padding: '12px 16px', borderRadius: 8, border: '1px solid #f87171', display: 'flex', gap: 12, alignItems: 'center', marginBottom: 20 }}>
                    <AlertCircle size={24} />
                    <div>
                      <strong style={{ display: 'block', fontSize: 14 }}>¡ATENCIÓN! Comprobante Duplicado Detectado</strong>
                      <span style={{ fontSize: 12 }}>Ya existe un registro con RUC <b>{datosFactura.ruc}</b> y Número <b>{datosFactura.numero_comprobante}</b>.</span>
                    </div>
                  </div>
                )}

                {procesandoPdf ? (
                  <div style={{ textAlign: 'center', padding: '40px 0' }}>
                    <RefreshCw size={32} className="spin" style={{ margin: '0 auto 16px', color: 'var(--naranja)' }} />
                    <p>Analizando e Identificando Documento...</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ background: '#3b82f615', padding: 12, borderRadius: 8, border: '1px dashed #3b82f6' }}>
                      <label style={{ fontSize: 12, fontWeight: 700, color: '#3b82f6', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                        <ExternalLink size={16} /> Enlace de Google Drive
                      </label>
                      <input type="url" placeholder="https://drive.google.com/file/d/..." value={datosFactura.enlace_drive} onChange={e => cambiarDatoFactura('enlace_drive', e.target.value)} style={{ width: '100%', fontSize: 13, padding: '8px 12px', border: '1px solid #3b82f655', borderRadius: 4 }} />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                      <div><label style={{ fontSize: 11, fontWeight: 600 }}>RUC</label><input type="text" value={datosFactura.ruc} onChange={e => cambiarDatoFactura('ruc', e.target.value)} style={{ width: '100%', fontSize: 13 }} /></div>
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 600 }}>Tipo Comprobante</label>
                        <select value={datosFactura.tipo_comprobante} onChange={e => cambiarDatoFactura('tipo_comprobante', e.target.value)} style={{ width: '100%', fontSize: 13 }}>
                          <option value="Factura">Factura</option>
                          <option value="Boleta">Boleta</option>
                          <option value="Otro">Otro</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 600 }}>Fecha</label>
                        <input type="date" value={datosFactura.fecha} onChange={e => cambiarDatoFactura('fecha', e.target.value)} style={{ width: '100%', fontSize: 13 }} />
                        {esAntiguo && <p style={{ fontSize: 10, color: 'var(--texto-suave)', marginTop: 4 }}>+3 meses (Registro Histórico)</p>}
                      </div>
                      <div style={{ gridColumn: '1 / -1' }}><label style={{ fontSize: 11, fontWeight: 600 }}>Proveedor / Empresa</label><input type="text" value={datosFactura.proveedor} onChange={e => cambiarDatoFactura('proveedor', e.target.value)} style={{ width: '100%', fontSize: 13 }} /></div>
                      <div style={{ gridColumn: '1 / -1' }}><label style={{ fontSize: 11, fontWeight: 600 }}>N° Boleta/Factura</label><input type="text" value={datosFactura.numero_comprobante} onChange={e => cambiarDatoFactura('numero_comprobante', e.target.value)} style={{ width: '100%', fontSize: 13 }} /></div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                      <h4 style={{ fontSize: 13, fontWeight: 700 }}>Relación con Almacén</h4>
                      {modoIngreso === 'manual' && (
                        <button onClick={agregarFilaManual} className="btn-ghost" style={{ fontSize: 11, padding: '4px 8px', color: '#10b981' }}>
                          <Plus size={14} /> Fila
                        </button>
                      )}
                    </div>

                    {datosFactura.items.map((item) => {
                      const qty = Number(item.cantidad) || 0
                      const unitarioDerivado = qty > 0 ? (Number(item.precio_total_linea) / qty).toFixed(4) : '0.0000'
                      return (
                        <div key={item.id_temp} style={{ padding: 12, border: `1px solid ${item.estado === 'vinculado' ? '#10b981' : '#f59e0b'}`, borderRadius: 8, marginBottom: 12, background: item.estado === 'vinculado' ? '#10b98108' : '#f59e0b08', position: 'relative' }}>
                          {modoIngreso === 'manual' && datosFactura.items.length > 1 && (
                            <button onClick={() => quitarFila(item.id_temp)} style={{ position: 'absolute', top: 8, right: 8, background: 'none', border: 'none', color: '#D00', cursor: 'pointer', fontSize: 12 }}>X</button>
                          )}
                          <div style={{ marginBottom: 12 }}>
                            <label style={{ fontSize: 10, color: 'var(--texto-suave)' }}>Descripción Original (Boleta):</label>
                            <input type="text" value={item.nombreOriginal} onChange={e => cambiarDatoItem(item.id_temp, 'nombreOriginal', e.target.value)} style={{ width: '100%', fontSize: 13, fontWeight: 600, padding: '4px 8px', border: '1px solid var(--borde)', borderRadius: 4 }} />
                          </div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                            <BuscadorProductos item={item} productosDB={productosDB} onSelect={(id) => emparejarProducto(item.id_temp, id)} />
                            {item.estado === 'vinculado' ? <CheckCircle size={20} color="#10b981" /> : <AlertCircle size={18} color="#f59e0b" />}
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <div style={{ flex: 1 }}><label style={{ fontSize: 10 }}>Cantidad (0 si no cuenta)</label><input type="number" value={item.cantidad} onChange={e => cambiarDatoItem(item.id_temp, 'cantidad', e.target.value === '' ? '' : Number(e.target.value))} style={{ width: '100%', fontSize: 12 }} /></div>
                            <div style={{ flex: 1 }}><label style={{ fontSize: 10 }}>Suma en Boleta (S/)</label><input type="number" step="any" value={item.precio_total_linea} onChange={e => cambiarDatoItem(item.id_temp, 'precio_total_linea', e.target.value)} style={{ width: '100%', fontSize: 12 }} /></div>
                          </div>
                          <div style={{ marginTop: 8, textAlign: 'right' }}><span style={{ fontSize: 11, color: 'var(--texto-suave)' }}>Unitario Base: <b>S/ {unitarioDerivado}</b></span></div>
                        </div>
                      )
                    })}

                    <div style={{ background: 'var(--fondo)', padding: 16, borderRadius: 8, border: '1px solid var(--borde)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div><label style={{ fontSize: 11, fontWeight: 600 }}>Suma Subtotales</label><input type="number" step="any" value={datosFactura.subtotal} readOnly style={{ width: '100%', fontSize: 13 }} /></div>
                        <div><label style={{ fontSize: 11, fontWeight: 600 }}>IGV (S/)</label><input type="number" step="any" value={datosFactura.igv} onChange={e => cambiarDatoFactura('igv', e.target.value)} style={{ width: '100%', fontSize: 13 }} /></div>
                        <div><label style={{ fontSize: 11, fontWeight: 600 }}>Otros Cargos</label><input type="number" step="any" value={datosFactura.otros_cargos} onChange={e => cambiarDatoFactura('otros_cargos', e.target.value)} style={{ width: '100%', fontSize: 13 }} /></div>
                        <div><label style={{ fontSize: 11, fontWeight: 800, color: 'var(--naranja)' }}>TOTAL FINAL (S/)</label><input type="number" step="any" value={datosFactura.total} onChange={e => cambiarDatoFactura('total', e.target.value)} style={{ width: '100%', fontSize: 14, fontWeight: 700, color: 'var(--naranja)', border: '1px solid var(--naranja)' }} /></div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div style={{ padding: 16, borderTop: '1px solid var(--borde)' }}>
                <button onClick={guardarCompra} disabled={procesandoPdf || datosFactura.items.length === 0} className="btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                  <ListChecks size={18} style={{ marginRight: 8 }} /> Aprobar y Guardar Compra
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* -------------------- TAB HISTORIAL -------------------- */}
      {tabActual === 'historial' && (
        <div className="no-print" style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card" style={{ padding: '16px 20px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '100%', position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: 12, top: 10, color: 'var(--texto-suave)' }} />
                <input type="text" placeholder="Buscar Proveedor, RUC, Producto, N° Boleta..." value={busquedaHistorial} onChange={(e) => { setBusquedaHistorial(e.target.value); setPaginaActual(1) }} style={{ width: '100%', padding: '8px 12px 8px 36px', fontSize: 13, borderRadius: 8, border: '1px solid var(--borde)' }} />
              </div>
              <div style={{ display: 'flex', gap: 12, width: '100%' }}>
                <input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ flex: 1, padding: '6px 10px', fontSize: 12 }} />
                <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ flex: 1, padding: '6px 10px', fontSize: 12 }} />
              </div>
              <div style={{ display: 'flex', gap: 8, width: '100%', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
                <select value={filtroDoc} onChange={e => setFiltroDoc(e.target.value)} style={{ padding: '4px 8px', fontSize: 11, borderRadius: 4, border: '1px solid var(--borde)' }}>
                  <option value="Todos">Todos (Factura y Boleta)</option>
                  <option value="Factura">Solo Facturas</option>
                  <option value="Boleta">Solo Boletas</option>
                </select>
                <button onClick={exportarCSV} className="btn-ghost" style={{ fontSize: 11, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 4 }}><Download size={14} /> CSV</button>
                <button onClick={exportarTXT} className="btn-ghost" style={{ fontSize: 11, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 4 }}><FileText size={14} /> TXT</button>
                <button onClick={exportarPDF} className="btn-ghost" style={{ fontSize: 11, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 4, color: '#D00' }}><Printer size={14} /> Listado PDF</button>
              </div>
            </div>

            {cargando ? <div className="spinner" style={{ margin: '40px auto' }} /> : comprasFiltradasHistorial.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--texto-suave)' }}>Sin resultados.</div>
            ) : (
              <>
                {comprasPaginadasHistorial.map(c => (
                  <div
                    key={c.id}
                    onClick={() => setCompraExpandida(c.id)}
                    className="card"
                    style={{
                      padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer',
                      border: compraExpandida === c.id ? '2px solid var(--naranja)' : '1px solid var(--borde)'
                    }}
                  >
                    <div>
                      <h3 style={{ fontSize: 14, fontWeight: 700, color: compraExpandida === c.id ? 'var(--naranja)' : 'var(--texto)' }}>{c.empresa}</h3>
                      <p style={{ fontSize: 11, color: 'var(--texto-suave)' }}>{c.fecha_compra} | {c.tipo_comprobante || 'Factura'}: {c.numero_comprobante || 'S/N'}</p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <p style={{ fontSize: 16, fontWeight: 800, color: '#ef4444' }}>S/ {Number(c.total).toFixed(2)}</p>
                    </div>
                  </div>
                ))}
                <Paginador
                  totalItems={comprasFiltradasHistorial.length}
                  itemsPorPagina={itemsPorPagina}
                  setItemsPorPagina={setItemsPorPagina}
                  paginaActual={paginaActual}
                  setPaginaActual={setPaginaActual}
                  esMiller={esMiller}
                />
              </>
            )}
          </div>

          <div style={{ flex: '1 1 440px', position: 'sticky', top: 20 }}>
            {compraActiva ? (
              <div id="zona-impresion" style={{ background: '#fff', color: '#0f172a', borderRadius: 12, boxShadow: '0 10px 25px rgba(0,0,0,0.18)', padding: 28, fontFamily: '"Courier New", Courier, monospace', border: '1px solid #cbd5e1', position: 'relative' }}>
                <div className="no-print" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginBottom: 14, flexWrap: 'wrap' }}>
                  <button onClick={() => eliminarCompra(compraActiva.id)} className="btn-ghost" title="Eliminar" style={{ padding: 8, color: '#ef4444', border: '1px solid #fecaca', background: '#fef2f2' }}><Trash2 size={16} /></button>
                  <button onClick={() => abrirEdicion(compraActiva)} className="btn-ghost" title="Editar" style={{ padding: 8, color: '#d97706', border: '1px solid #fde68a', background: '#fffbeb' }}><Edit3 size={16} /></button>
                  <button onClick={() => setOcultarAlmacen(!ocultarAlmacen)} className="btn-ghost" title="Almacén" style={{ padding: 8, background: '#f8fafc' }}>{ocultarAlmacen ? <EyeOff size={16} color="#475569" /> : <Eye size={16} color="#2563eb" />}</button>
                  <button onClick={() => window.print()} className="btn-primary" style={{ padding: 8, background: '#0f172a', color: '#fff' }}><Printer size={16} /> Imprimir Doc.</button>
                </div>

                <div style={{ textAlign: 'center', borderBottom: '2px dashed #cbd5e1', paddingBottom: 14, marginBottom: 16 }}>
                  <Receipt size={32} style={{ margin: '0 auto 6px', color: '#475569' }} className="no-print" />
                  <h2 style={{ fontSize: 17, fontWeight: 800, textTransform: 'uppercase', margin: 0 }}>Comprobante Digital</h2>
                  <p style={{ fontSize: 11, color: '#64748b', margin: '4px 0 0' }}>{compraActiva.tipo_comprobante || 'Factura'} · {compraActiva.numero_comprobante || 'S/N'}</p>
                </div>

                <div style={{ marginBottom: 18, fontSize: 13, lineHeight: 1.65 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>PROVEEDOR:</b> <span style={{ textAlign: 'right' }}>{compraActiva.empresa}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>RUC:</b> <span>{compraActiva.ruc || 'S/N'}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>N° COMPROBANTE:</b> <span>{compraActiva.numero_comprobante || 'S/N'}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>FECHA:</b> <span>{compraActiva.fecha_compra}</span></div>
                </div>

                <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', marginBottom: 14 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px dashed #94a3b8' }}>
                      <th style={{ textAlign: 'left', padding: '6px 0' }}>CANT</th>
                      <th style={{ textAlign: 'left', padding: '6px 4px' }}>DESCRIPCIÓN</th>
                      <th style={{ textAlign: 'right', padding: '6px 0' }}>COSTO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(compraActiva.compra_items || []).map((item) => (
                      <tr key={item.id} style={{ borderBottom: '1px dashed #e2e8f0' }}>
                        <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{item.cantidad}</td>
                        <td style={{ padding: '8px 4px' }}>
                          <div style={{ fontWeight: 700 }}>{item.nombre_original || 'Sin descripción'}</div>
                          {!ocultarAlmacen && item.productos && (
                            <div style={{ fontSize: 10, color: '#2563eb', fontWeight: 600, marginTop: 2 }}>↳ Almacén: {item.productos.nombre}</div>
                          )}
                          {!ocultarAlmacen && !item.productos && !esActivaAntigua && (
                            <div className="no-print" style={{ marginTop: 6, background: '#fef3c7', padding: 6, borderRadius: 4, border: '1px dashed #f59e0b' }}>
                              <p style={{ fontSize: 10, color: '#b45309', fontWeight: 700, marginBottom: 4 }}>⚠️ Producto Pendiente (Subsanar):</p>
                              <BuscadorProductos item={{ producto_db_id: null }} productosDB={productosDB} placeholder="Buscar y vincular..." onSelect={(id) => subsanarPendiente(compraActiva.id, item.id, id, item.cantidad)} />
                            </div>
                          )}
                          <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>Unit. Real: S/ {Number(item.precio_unitario || 0).toFixed(4)}</div>
                        </td>
                        <td style={{ padding: '8px 0', textAlign: 'right', verticalAlign: 'top', fontWeight: 600 }}>S/ {Number(item.subtotal || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div style={{ borderTop: '1px dashed #94a3b8', paddingTop: 12, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569', marginBottom: 4 }}><span>SUBTOTAL:</span><span>S/ {Number(compraActiva.subtotal || 0).toFixed(2)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569', marginBottom: 4 }}><span>IGV:</span><span>S/ {Number(compraActiva.igv || 0).toFixed(2)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569', marginBottom: 8 }}><span>OTROS:</span><span>S/ {Number(compraActiva.otros_cargos || 0).toFixed(2)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 16, borderTop: '2px solid #0f172a', paddingTop: 8 }}><span>TOTAL PAGADO:</span><span>S/ {Number(compraActiva.total || 0).toFixed(2)}</span></div>
                </div>

                {compraActiva.enlace_drive ? (
                  <div className="no-print" style={{ marginTop: 20, textAlign: 'center' }}>
                    <a href={compraActiva.enlace_drive} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#2563eb', color: '#fff', padding: '10px 18px', borderRadius: 8, textDecoration: 'none', fontSize: 12, fontWeight: 700 }}>
                      <ExternalLink size={15} /> Ver PDF Original en Drive
                    </a>
                  </div>
                ) : (
                  <p className="no-print" style={{ marginTop: 14, textAlign: 'center', fontSize: 11, color: '#64748b' }}>Sin enlace de Drive registrado.</p>
                )}
              </div>
            ) : (
              <div style={{ height: '100%', minHeight: 400, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--texto-suave)', border: '2px dashed var(--borde)', borderRadius: 12 }}>
                <Receipt size={48} style={{ opacity: 0.3, marginBottom: 16 }} />
                <p>Selecciona un registro</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* -------------------- TAB TABLAS (ESTILO SUNAT / RCE PARA CONCILIAR) -------------------- */}
      {tabActual === 'tablas' && (
        <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ padding: '16px 20px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Mes SUNAT:</label>
              <input type="month" value={mesTabla} onChange={e => seleccionarMesTabla(e.target.value)} style={{ padding: '6px 10px', fontSize: 13 }} />
            </div>
            <div style={{ flex: 1, minWidth: 220, position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--texto-suave)' }} />
              <input value={busquedaTabla} onChange={e => setBusquedaTabla(e.target.value)} placeholder="Filtrar por RUC, proveedor o serie-número..." style={{ paddingLeft: 32, fontSize: 13 }} />
            </div>
            <button onClick={exportarTablaSunatCSV} className="btn-primary" style={{ fontSize: 12, padding: '8px 14px' }}>
              <Download size={14} /> Exportar Tabla CSV
            </button>
          </div>

          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, whiteSpace: 'nowrap' }}>
              <thead>
                <tr style={{ background: 'var(--fondo)', borderBottom: '2px solid var(--borde)' }}>
                  <th style={{ padding: '10px 10px', textAlign: 'left' }}>Fecha emisión</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>Tipo CP</th>
                  <th style={{ padding: '10px 8px', textAlign: 'left' }}>Serie</th>
                  <th style={{ padding: '10px 8px', textAlign: 'left' }}>Número</th>
                  <th style={{ padding: '10px 10px', textAlign: 'left' }}>RUC</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Razón Social</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right' }}>BI Gravado</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right' }}>IGV</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right' }}>No Gravado</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right' }}>Otros</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right' }}>Total CP</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>Moneda</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>Drive</th>
                </tr>
              </thead>
              <tbody>
                {filasTablaSunat.length === 0 ? (
                  <tr>
                    <td colSpan={13} style={{ padding: 28, textAlign: 'center', color: 'var(--texto-suave)' }}>
                      No hay comprobantes registrados en el periodo seleccionado.
                    </td>
                  </tr>
                ) : (
                  filasTablaSunat.map(c => {
                    const { serie, correlativo } = separarSerieCorrelativo(c.numero_comprobante)
                    const base = Number(c.subtotal || 0)
                    const igv = Number(c.igv || 0)
                    const otros = Number(c.otros_cargos || 0)
                    const total = Number(c.total || 0)
                    const noGrav = Math.max(0, total - base - igv - otros)
                    const tipoCode = (c.tipo_comprobante || '').toLowerCase().includes('boleta') ? '03' : '01'

                    return (
                      <tr
                        key={c.id}
                        onClick={() => { setCompraExpandida(c.id); setTabActual('historial') }}
                        style={{ borderBottom: '1px solid var(--borde)', cursor: 'pointer' }}
                      >
                        <td style={{ padding: '9px 10px' }}>{c.fecha_compra}</td>
                        <td style={{ padding: '9px 8px', textAlign: 'center' }}>{tipoCode}</td>
                        <td style={{ padding: '9px 8px', fontWeight: 600 }}>{serie}</td>
                        <td style={{ padding: '9px 8px' }}>{correlativo}</td>
                        <td style={{ padding: '9px 10px' }}>{c.ruc || '-'}</td>
                        <td style={{ padding: '9px 12px', fontWeight: 600 }}>{c.empresa}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>{base.toFixed(2)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>{igv.toFixed(2)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>{noGrav.toFixed(2)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>{otros.toFixed(2)}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800 }}>{total.toFixed(2)}</td>
                        <td style={{ padding: '9px 8px', textAlign: 'center' }}>PEN</td>
                        <td style={{ padding: '9px 8px', textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                          {c.enlace_drive ? (
                            <a href={c.enlace_drive} target="_blank" rel="noopener noreferrer" style={{ color: '#3b82f6' }}><ExternalLink size={14} /></a>
                          ) : '-'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
              {filasTablaSunat.length > 0 && (
                <tfoot>
                  <tr style={{ background: 'var(--fondo)', borderTop: '2px solid var(--borde)', fontWeight: 800 }}>
                    <td colSpan={6} style={{ padding: '10px 12px' }}>TOTAL ({filasTablaSunat.length} comprobantes)</td>
                    <td style={{ padding: '10px 10px', textAlign: 'right' }}>{totalesSunat.base.toFixed(2)}</td>
                    <td style={{ padding: '10px 10px', textAlign: 'right' }}>{totalesSunat.igv.toFixed(2)}</td>
                    <td style={{ padding: '10px 10px', textAlign: 'right' }}>{totalesSunat.noGrav.toFixed(2)}</td>
                    <td style={{ padding: '10px 10px', textAlign: 'right' }}>{totalesSunat.otros.toFixed(2)}</td>
                    <td style={{ padding: '10px 10px', textAlign: 'right', color: 'var(--naranja)' }}>{totalesSunat.total.toFixed(2)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* -------------------- TAB ANÁLISIS (COMPLETO) -------------------- */}
      {tabActual === 'analisis' && (
        <div className="analisis-container no-print">
          <div className="card" style={{ padding: '16px 20px', marginBottom: 20, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 240, position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: 10, color: 'var(--texto-suave)' }} />
              <input type="text" placeholder="🔍 Filtrar métricas por producto..." value={busquedaAnalisis} onChange={(e) => setBusquedaAnalisis(e.target.value)} style={{ width: '100%', padding: '8px 12px 8px 36px', fontSize: 13, borderRadius: 8, border: '1px solid var(--borde)' }} />
            </div>
            <input type="month" value={mesTabla} onChange={e => seleccionarMesTabla(e.target.value)} style={{ padding: '6px 10px', fontSize: 12 }} />
            <select value={filtroDoc} onChange={e => setFiltroDoc(e.target.value)} style={{ padding: '6px 10px', fontSize: 12, borderRadius: 8, border: '1px solid var(--borde)' }}>
              <option value="Todos">Todos (Factura y Boleta)</option>
              <option value="Factura">Solo Facturas</option>
              <option value="Boleta">Solo Boletas</option>
            </select>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={16} color="var(--texto-suave)" />
              <input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} />
              <span>-</span>
              <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
            <div className="card" style={{ padding: 20, borderTop: '3px solid #ef4444' }}><p style={{ fontSize: 12, color: 'var(--texto-suave)', fontWeight: 600 }}>Total Invertido</p><h3 style={{ fontSize: 26, fontWeight: 800, marginTop: 4, color: '#ef4444' }}>S/ {gastoTotal.toFixed(2)}</h3></div>
            <div className="card" style={{ padding: 20, borderTop: '3px solid #3b82f6' }}><p style={{ fontSize: 12, color: 'var(--texto-suave)', fontWeight: 600 }}>Unidades Compradas</p><h3 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{productosComprados}</h3></div>
            <div className="card" style={{ padding: 20, borderTop: '3px solid var(--naranja)' }}><p style={{ fontSize: 12, color: 'var(--texto-suave)', fontWeight: 600 }}>Productos Distintos</p><h3 style={{ fontSize: 26, fontWeight: 800, marginTop: 4, color: 'var(--naranja)' }}>{statsArray.length}</h3></div>
            <div className="card" style={{ padding: 20 }}><p style={{ fontSize: 12, color: 'var(--texto-suave)', fontWeight: 600 }}>Gasto Diario Promedio</p><h3 style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>S/ {promedioGastoDiario.toFixed(2)}</h3></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, marginBottom: 24 }}>
            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 16 }}>Inversión por Día (S/)</h3>
              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartDiasData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--borde)" />
                    <XAxis dataKey="Fecha" fontSize={11} tickMargin={10} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="Inversión" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 16 }}>Top 10 Productos (Mayor Inversión)</h3>
              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--borde)" />
                    <XAxis type="number" fontSize={11} />
                    <YAxis dataKey="name" type="category" width={120} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="Inversión" fill="#ef4444" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, marginBottom: 24 }}>
            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, color: 'var(--naranja)' }}>🔥 Productos Más Comprados (Unidades)</h3>
              {topComprados.map((p, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--borde)' }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{p.nombre}</span>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{p.cantidad} unid.</span>
                </div>
              ))}
            </div>
            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>🧊 Productos Menos Comprados</h3>
              {menosComprados.map((p, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--borde)' }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{p.nombre}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--texto-suave)' }}>{p.cantidad} unid.</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 12 }}>Análisis de Costos y Precios Sugeridos</h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--borde)' }}>
                    <th style={{ padding: '10px 8px' }}>Producto (Almacén)</th>
                    <th style={{ padding: '10px 8px' }}>Costo Prom. Compra</th>
                    <th style={{ padding: '10px 8px' }}>Precio Venta (Actual)</th>
                    <th style={{ padding: '10px 8px', color: '#10b981' }}>Precio Sugerido (+30%)</th>
                  </tr>
                </thead>
                <tbody>
                  {[...statsArray].sort((a, b) => b.gasto - a.gasto).map(p => {
                    const prodAlmacen = productosDB.find(x => x.id === p.id)
                    const precioVenta = prodAlmacen ? Number(prodAlmacen.precio || 0) : 0
                    const precioSugerido = p.costoPromedio * 1.30
                    const necesitaSubir = precioVenta < precioSugerido
                    return (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--borde)', background: necesitaSubir ? 'rgba(239,68,68,0.08)' : 'transparent' }}>
                        <td style={{ padding: '10px 8px', fontWeight: 600 }}>{p.nombre}</td>
                        <td style={{ padding: '10px 8px' }}>S/ {p.costoPromedio.toFixed(2)}</td>
                        <td style={{ padding: '10px 8px', color: necesitaSubir ? '#ef4444' : 'inherit', fontWeight: necesitaSubir ? 700 : 400 }}>S/ {precioVenta.toFixed(2)}</td>
                        <td style={{ padding: '10px 8px', fontWeight: 800, color: '#10b981' }}>S/ {precioSugerido.toFixed(2)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------- MODAL DE EDICIÓN -------------------- */}
      {modalEdicion && datosEdicion && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div className="card" style={{ width: '100%', maxWidth: 700, maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--borde)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: 'var(--fondo)', zIndex: 10 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}><Edit3 size={20} color="#f59e0b" /> Editando Comprobante</h2>
              <button onClick={() => setModalEdicion(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="var(--texto-suave)" /></button>
            </div>
            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div><label style={{ fontSize: 11, fontWeight: 600 }}>Enlace de Google Drive</label><input type="url" value={datosEdicion.enlace_drive} onChange={e => cambiarDatoEdicion('enlace_drive', e.target.value)} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div><label style={{ fontSize: 11, fontWeight: 600 }}>RUC</label><input type="text" value={datosEdicion.ruc} onChange={e => cambiarDatoEdicion('ruc', e.target.value)} /></div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600 }}>Tipo Comprobante</label>
                  <select value={datosEdicion.tipo_comprobante} onChange={e => cambiarDatoEdicion('tipo_comprobante', e.target.value)}>
                    <option value="Factura">Factura</option>
                    <option value="Boleta">Boleta</option>
                    <option value="Otro">Otro</option>
                  </select>
                </div>
                <div><label style={{ fontSize: 11, fontWeight: 600 }}>Fecha</label><input type="date" value={datosEdicion.fecha} onChange={e => cambiarDatoEdicion('fecha', e.target.value)} /></div>
              </div>
              <div><label style={{ fontSize: 11, fontWeight: 600 }}>Proveedor</label><input type="text" value={datosEdicion.proveedor} onChange={e => cambiarDatoEdicion('proveedor', e.target.value)} /></div>
              <div><label style={{ fontSize: 11, fontWeight: 600 }}>N° Comprobante</label><input type="text" value={datosEdicion.numero_comprobante} onChange={e => cambiarDatoEdicion('numero_comprobante', e.target.value)} /></div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ fontSize: 13, fontWeight: 700 }}>Productos</h4>
                <button onClick={agregarFilaEdicion} className="btn-ghost" style={{ fontSize: 11, padding: '4px 8px', color: '#10b981' }}><Plus size={14} /> Añadir Fila</button>
              </div>
              {datosEdicion.items.map((item) => (
                <div key={item.id_temp} style={{ padding: 10, border: '1px solid var(--borde)', borderRadius: 8, position: 'relative' }}>
                  {datosEdicion.items.length > 1 && <button onClick={() => quitarFilaEdicion(item.id_temp)} style={{ position: 'absolute', top: 6, right: 8, background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>X</button>}
                  <input type="text" value={item.nombreOriginal} onChange={e => cambiarDatoItemEdicion(item.id_temp, 'nombreOriginal', e.target.value)} style={{ marginBottom: 8, fontSize: 12 }} />
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <BuscadorProductos item={item} productosDB={productosDB} onSelect={(id) => emparejarProductoEdicion(item.id_temp, id)} />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input type="number" value={item.cantidad} onChange={e => cambiarDatoItemEdicion(item.id_temp, 'cantidad', e.target.value === '' ? '' : Number(e.target.value))} placeholder="Cant" style={{ fontSize: 12 }} />
                    <input type="number" step="any" value={item.precio_total_linea} onChange={e => cambiarDatoItemEdicion(item.id_temp, 'precio_total_linea', e.target.value)} placeholder="Subtotal" style={{ fontSize: 12 }} />
                  </div>
                </div>
              ))}
              <div><label style={{ fontSize: 11, fontWeight: 800, color: 'var(--naranja)' }}>TOTAL FINAL (S/)</label><input type="number" step="any" value={datosEdicion.total} onChange={e => cambiarDatoEdicion('total', e.target.value)} /></div>
            </div>
            <div style={{ padding: 16, borderTop: '1px solid var(--borde)', display: 'flex', gap: 12 }}>
              <button onClick={() => setModalEdicion(false)} className="btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>Cancelar</button>
              <button onClick={guardarEdicion} disabled={cargando} className="btn-primary" style={{ flex: 2, justifyContent: 'center', background: '#f59e0b' }}><Save size={16} /> Guardar Cambios</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
