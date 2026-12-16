/* On-demand balance view: no persistence, automatic requests or cloud writes. */
(function(root){
 'use strict';
 const B=root.HubAccountBalances,section=document.createElement('section');section.className='card account-balances';section.id='accountBalances';
 section.innerHTML='<h2>口座ごとの確認残高</h2><p>銀行などで確認した時点の残高です。現在残高の自動取得や、予定・振替からの推計ではありません。</p><button type="button" id="accountBalancesRead">確認残高を読み込む</button><p id="accountBalancesStatus" role="status">6口座の残高は未確認です。</p><div id="accountBalancesRows"></div>';
 document.getElementById('moneySyncCard').after(section);
 const status=section.querySelector('#accountBalancesStatus'),button=section.querySelector('button'),list=section.querySelector('#accountBalancesRows');
 const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
 function draw(accounts){list.replaceChildren();for(const a of accounts){
  const card=node('article','');card.className='account-balance';
  const heading=node('div','');heading.className='account-balance-heading';heading.append(node('h3',a.label),node('strong',a.confirmed?a.amount.toLocaleString('ja-JP')+' 円':'未確認'));card.append(heading);
  card.append(node('p',a.branch?a.branch+'｜口座 '+a.accountNumber:a.confirmed?'末尾 '+a.last4+'｜支店・口座番号は未登録':'支店・口座番号は未登録'));
  if(a.confirmed){card.append(node('p','確認 '+new Date(a.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})+'（日本時間）'));const detail=node('details','');detail.append(node('summary','確認根拠'),node('p',a.evidence));card.append(detail);}list.append(card);
 }}
 draw(B.parse([B.HEADERS]));
 button.onclick=async()=>{button.disabled=true;draw(B.parse([B.HEADERS]));try{
  const before=await root.HubMoneyStore.state(),config=before.meta.config;if(!config||config.owner!==root.HubGoogle.account().email)throw Error('本人の既存のお金台帳への接続を確認してください');
  if(root.HubMoneySync.state().busy)throw Error('お金の同期が終わってから読み込んでください');
  status.textContent='確認残高を読取り中です。';const grant=await root.HubGoogle.connectForMoney(),result=await root.HubMoneyCloud.create().readBalances(grant,config);
  const after=await root.HubMoneyStore.state();if(JSON.stringify(after.meta.config)!==JSON.stringify(config)||root.HubGoogle.account().email!==config.owner)throw Error('読取り中に接続設定が変わりました');
  draw(result.accounts);status.textContent=result.missing?'残高の確認記録はまだありません。口座の対応と確認済み残高の登録が必要です。':'読取 '+new Date(result.readAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})+'（日本時間）｜確認記録あり '+result.accounts.filter(a=>a.confirmed).length+'/6口座。残高の時点は各口座に表示しています。';
 }catch(error){status.textContent='残高は未確認：'+error.message;}finally{button.disabled=false;}};
})(globalThis);
