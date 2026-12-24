import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,change,balance,stats,S,monto} from './modelo.mjs'
function feria(){
 let s=initial()
 const act=(kind,props={},now=1000)=> s=change(s,{v:s.v,id:0,i:0,kind,...props},now)
 return {act,get:()=>s}
}
test('15 puestos y conservación del dinero',()=>{
 const s=initial(),r=stats(s)
 assert.equal(r.rows.length,15)
 assert.equal(r.rows.reduce((sum,row)=>sum+row.neto,0),r.fee+s.people.reduce((sum,n,id)=>sum+balance(s,id),0))
 assert.equal(balance(s,0),180000)
})
test('sin aprobación no hay movimiento y no se puede cerrar',()=>{
 const {act,get}=feria()
 act('join')
 act('request',{price:600000,n:1,earn:true})
 assert.throws(()=>act('close'))
 assert.throws(()=>act('approve',{i:5}))
 assert.equal(balance(get(),0),180000)
 act('cancel')
 assert.throws(()=>act('approve'))
 assert.equal(balance(get(),0),180000)
})
test('se acredita una sola vez y sobre la diferencia pagada en dinero',()=>{
 const {act,get}=feria()
 act('join');act('request',{price:600000,n:1,earn:true})
 const v=get().v
 act('approve')
 assert.equal(balance(get(),0),180000-S+24750)
 assert.throws(()=>act('approve',{v}))
 assert.throws(()=>act('approve'))
 assert.equal(stats(get()).rows[0].neto,27500-S)
})
test('no se puede gastar de más ni confirmar fuera del turno',()=>{
 const {act}=feria()
 act('join')
 assert.throws(()=>act('request',{price:10000,n:1}))
 assert.throws(()=>act('request',{price:900000,n:4}))
 act('request',{price:100000,n:1})
 assert.throws(()=>act('approve',{},301000))
 act('expire',{},301000)
 act('close')
 assert.throws(()=>act('join'))
})
test('el cambio de tasa y el nuevo fin de semana conservan el historial',()=>{
 const {act,get}=feria()
 const before=stats(get())
 act('close');act('next')
 act('rate',{rate:3})
 act('join');act('request',{price:1200000,n:0,earn:true});act('approve')
 assert.equal(stats(get()).repeat,1)
 assert.equal(balance(get(),0),180000+32400)
 assert.equal(stats(get(),1).fee,before.fee)
 assert.equal(stats(get()).fee,3600)
 assert.equal(monto(1200000,5).credito,54000)
})
test('pausa por puesto, reactivación y canje de promoción',()=>{
 const {act,get}=feria()
 act('active');assert.throws(()=>act('join'));act('active')
 act('offer',{title:'Mate de gres',cost:3,offer:true})
 act('join',{want:true});act('request',{promo:true});act('approve')
 assert.equal(get().tx.at(-1).paid,0);assert.equal(balance(get(),0),30000)
})
