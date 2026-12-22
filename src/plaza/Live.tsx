import { useApp } from '../state'
import { Presentation } from './Presentation'
export default function Live() {
  const { detail, go } = useApp()
  if (detail === 'show') return <Presentation />
  return (
    <>
      <div className="heading">
        <h1>Live rooms</h1>
      </div>
      <button className="btn" onClick={() => go('live', 'show')}>
        Watch demo
      </button>
    </>
  )
}
