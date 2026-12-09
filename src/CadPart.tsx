import { useRef, useState } from 'react'
import { normalized, svgPath } from './contours'
import { readDXFFile } from './dxfImport'
import { millimeters } from './Measures'
import { blank } from './model'
import { errorMessage, type Part } from './types'
import sampleDXF from '../examples/star-100.dxf?raw'

const sampleFilename = 'star-100.dxf'
const sampleURL = 'data:application/dxf;charset=utf-8,' + encodeURIComponent(sampleDXF)

type Preview = {
  shape: ReturnType<typeof normalized>
  path: string
  unit: string
}

export function CadPart({ add, close }: { add: (parts: Part[]) => void; close: () => void }) {
  const [drawing, setDrawing] = useState<Preview | null>(null)
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const shape = drawing?.shape

  async function load(file?: File) {
    const id = ++request.current
    setError('')
    setDrawing(null)
    setLoading(!!file)
    if (!file) return
    try {
      const next = await readDXFFile(file)
      if (id !== request.current) return
      setName(file.name.replace(/\.dxf$/i, ''))
      setDrawing({ shape: normalized(next.paths), path: svgPath(next.paths), unit: next.unit })
    } catch (reason) {
      if (id === request.current) setError(errorMessage(reason))
    } finally {
      if (id === request.current) setLoading(false)
    }
  }
  function submit() {
    if (!shape) return
    try {
      add([
        {
          ...blank(),
          name: name.trim(),
          q: Number(quantity),
          shape: 'Контур',
          w: shape.w,
          h: shape.h,
          contour: shape.contour,
        },
      ])
      close()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }
  return (
    <>
      <p>
        Загрузите плоскую деталь в формате .dxf. Для чертежа .cdw или фрагмента .frw выберите в
        КОМПАС «Файл → Сохранить как → AutoCAD DXF» и сохраните контур в масштабе 1:1.
      </p>
      <label>
        Файл детали DXF
        <input
          ref={fileInput}
          type="file"
          accept=".dxf"
          onChange={(event) => void load(event.target.files?.[0])}
        />
      </label>
      <div className="cadExample">
        <button
          type="button"
          onClick={() => {
            if (fileInput.current) fileInput.current.value = ''
            void load(new File([sampleDXF], sampleFilename))
          }}
        >
          Попробовать на звёздочке
        </button>
        <a href={sampleURL} download={sampleFilename}>
          Скачать пример DXF
        </a>
      </div>
      {loading && <p role="status">Читаем контур…</p>}
      {drawing && shape && (
        <>
          <figure className="cadPreview">
            <svg
              viewBox={[-shape.w * 0.06, -shape.h * 0.06, shape.w * 1.12, shape.h * 1.12].join(' ')}
              role="img"
              aria-label="Контур детали из DXF"
            >
              <path
                d={drawing.path}
                fill="#97c8cf"
                stroke="var(--ink)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
                fillRule="evenodd"
              />
            </svg>
            <figcaption>
              {millimeters(shape.w)} × {millimeters(shape.h)} мм · Отверстий:{' '}
              {shape.contour.length - 1}
            </figcaption>
          </figure>
          <p>Единицы файла — {drawing.unit}.</p>
          <div className="dimensions">
            <label>
              Название детали
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Количество
              <input
                type="number"
                min="1"
                max="2000"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button onClick={close}>Отмена</button>
        <button className="primary" disabled={!drawing || loading} onClick={submit}>
          Добавить в спецификацию
        </button>
      </footer>
    </>
  )
}
