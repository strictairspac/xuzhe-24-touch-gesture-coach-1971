import type { Field, Item } from '../core/types'
import { conflictViews } from '../domain/segments'
import { useWorkspace } from '../store'
import { Button } from '../library'

export default function RecordTable({ items, fields, editable, onEdit, onSegment }: {
  items: Item[]; fields: Field[]; editable: boolean; onEdit: (item: Item) => void
  onSegment?: (item: Item) => void
}) {
  const state = useWorkspace()
  const review = conflictViews(state)
  if (!items.length) return <div className="empty">没有符合条件的记录。请调整搜索或分组。</div>
  return <div className="table-scroll"><table aria-label="业务记录">
    <thead><tr><th scope="col">记录名称</th><th scope="col">分组</th>
      {fields.map(field => <th scope="col" key={field.key}>{field.label} {field.unit && <small>{field.unit}</small>}</th>)}
      <th scope="col">备注</th><th scope="col">路段补画</th>
      {editable && <th scope="col">操作</th>}
    </tr></thead>
    <tbody>{items.map(item => {
      const patches = state.patches.filter(patch => patch.itemId === item.id)
      const itemViews = review.filter(view => view.conflict.itemId === item.id)
      const pendingCount = itemViews.filter(view => !view.chosen).length
      return <tr key={item.id}><th scope="row">{item.name}</th><td>{item.group}</td>
        {fields.map(field => <td key={field.key}>{item.values[field.key]}</td>)}<td>{item.note || '—'}</td>
        <td><div className="segment-cell">
          <Button className="small-button segment-open-button" testId={'segment-open-' + item.id}
            aria-label={'圈定路段补画：' + item.name} onClick={() => onSegment?.(item)}>圈定补画</Button>
          {patches.length > 0 && <span className={'seg-count-pill' + (pendingCount ? ' has-pending' : '')}
            data-testid={'segment-count-' + item.id}>{patches.length} 补画{pendingCount ? ` · ${pendingCount} 待选` : ''}</span>}
        </div></td>
        {editable && <td><Button className="small-button" onClick={() => onEdit(item)} aria-label={'编辑 ' + item.name}>编辑</Button></td>}
      </tr>
    })}</tbody>
  </table></div>
}
