import { useState } from 'react'
import { COLLECTIONS, boardSet, coinSet } from '../lib/collections'
import { SKINS, COIN_STYLES, type CoinStyle, type SkinId } from '../lib/skins'

const tabs = [
  { id:'sets', label:'Sets', items:COLLECTIONS },
  { id:'themes', label:'Board themes', items:SKINS },
  { id:'coins', label:'Coin styles', items:COIN_STYLES },
] as const
type Tab = typeof tabs[number]
type Props = {skin:SkinId, coin:CoinStyle, onSkin:(skin:SkinId)=>void, onCoin:(coin:CoinStyle)=>void}
const size = 4

function Preview({board, piece}:{board?:SkinId, piece?:CoinStyle}) {
  const base=import.meta.env.BASE_URL
  return <span className="collection-preview" aria-hidden="true">
    {board && <img className="preview-board" src={base+'themes-3d/'+board+'.'+(boardSet(board)?'webp':'png')} alt="" />}
    {piece && <img className="preview-pair" src={base+'pieces-3d/'+piece+'.'+(coinSet(piece)?'webp':'png')} alt="" />}
  </span>
}

export function Appearance({skin,coin,onSkin,onCoin}:Props) {
  const [tab,setTab]=useState<Tab>(tabs[0])
  const activePage=(target:Tab)=>Math.max(0,Math.floor(target.items.findIndex(item=>
    item.id===(target.id==='coins'?coin:skin)
  )/size))
  const [page,setPage]=useState(()=>activePage(tab))
  const start=page*size
  const pageCount=Math.ceil(tab.items.length/size)

  function option(id:string, name:string, description:string, board?:SkinId, piece?:CoinStyle) {
    const active=(!board || board===skin) && (!piece || piece===coin)
    return <button key={tab.id+id} className={'theme-option'+(active?' selected':'')} aria-pressed={active}
      onClick={()=>{if(board) onSkin(board); if(piece) onCoin(piece)}}>
      <Preview board={board} piece={piece}/>
      <span className="theme-name">{name}</span>
      <span className="theme-desc">{description}</span>
    </button>
  }

  return <>
    <div className="style-tabs" role="group" aria-label="Customize appearance">
      {tabs.map(item=><button key={item.id} className={tab===item?'active':''} aria-pressed={tab===item}
        onClick={()=>{setTab(item); setPage(activePage(item))}}>{item.label} <span>{item.items.length}</span></button>)}
    </div>
    <div className="theme-grid" data-gallery={tab.id}>
      {tab.id==='sets' && COLLECTIONS.slice(start,start+size).map(set=>option(set.id,set.name,set.title,set.id,set.coin))}
      {tab.id==='themes' && SKINS.slice(start,start+size).map(board=>option(board.id,board.name,board.description,board.id))}
      {tab.id==='coins' && COIN_STYLES.slice(start,start+size).map(piece=>option(piece.id,piece.name,piece.description,undefined,piece.id))}
    </div>
    <div className="pager theme-pager">
      <button className="text-button" disabled={!page} onClick={()=>setPage(page-1)}>Previous {tab.id}</button>
      <span aria-live="polite">{page+1} / {pageCount}</span>
      <button className="text-button" disabled={page===pageCount-1} onClick={()=>setPage(page+1)}>More {tab.id}</button>
    </div>
  </>
}
