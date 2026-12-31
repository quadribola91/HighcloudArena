const currency={"150":"XDR","419":"XDR","TK":"NZD","TO":"TOP","PN":"NZD","BH":"BHD","GT":"GTQ","VG":"USD","ET":"ETB","UY":"UYU","NP":"NPR","IR":"IRR","VU":"VUV","NA":"NAD","AG":"XCD","AW":"AWG","TT":"TTD","CL":"CLP","AL":"ALL","AU":"AUD","GY":"GYD","DE":"EUR","BM":"BMD","BR":"BRL","MH":"USD","TD":"XAF","UZ":"UZS","DJ":"DJF","FM":"USD","CC":"AUD","DO":"DOP","US":"USD","MP":"USD","BQ":"USD","GR":"EUR","HT":"HTG","PS":"ILS","SE":"SEK","SC":"SCR","MS":"XCD","IM":"GBP","EC":"USD","PR":"USD","TG":"XOF","MC":"EUR","KN":"XCD","NI":"NIO","TJ":"TJS","FJ":"FJD","UA":"UAH","LC":"XCD","MO":"MOP","KI":"AUD","KY":"KYD","MM":"MMK","MX":"MXN","UM":"USD","AZ":"AZN","GL":"DKK","VN":"VND","GW":"XOF","AX":"EUR","LS":"ZAR","CV":"CVE","AD":"EUR","RU":"RUB","GQ":"XAF","LT":"EUR","BT":"BTN","MQ":"EUR","FR":"EUR","AF":"AFN","IS":"ISK","CW":"XCG","MN":"MNT","BI":"BIF","FO":"DKK","TV":"AUD","LU":"EUR","AT":"EUR","GM":"GMD","KZ":"KZT","FK":"FKP","BE":"EUR","BD":"BDT","MZ":"MZN","WS":"WST","NU":"NZD","GD":"XCD","RS":"RSD","MY":"MYR","DK":"DKK","YT":"EUR","SH":"SHP","ML":"XOF","GI":"GIP","SN":"XOF","MU":"MUR","TW":"TWD","JO":"JOD","ZW":"ZWG","CX":"AUD","TR":"TRY","001":"XDR","KM":"KMF","OM":"OMR","UG":"UGX","SZ":"SZL","VE":"VES","BY":"BYN","BF":"XOF","TZ":"TZS","BO":"BOB","SO":"SOS","IN":"INR","EE":"EUR","WF":"XPF","TM":"TMT","NC":"XPF","CH":"CHF","XK":"EUR","SM":"EUR","KG":"KGS","TN":"TND","LV":"EUR","029":"XCD","KE":"KES","IQ":"IQD","ST":"STN","PK":"PKR","LA":"LAK","IO":"USD","GU":"USD","LY":"LYD","MF":"EUR","SK":"EUR","AO":"AOA","YE":"YER","ES":"EUR","JM":"JMD","SD":"SDG","VA":"EUR","MR":"MRU","CM":"XAF","SL":"SLE","QA":"QAR","CN":"CNY","KR":"KRW","IT":"EUR","PL":"PLN","CF":"XAF","VI":"USD","MT":"EUR","ID":"IDR","PH":"PHP","HN":"HNL","CI":"XOF","NF":"AUD","CY":"EUR","PW":"USD","GB":"GBP","BJ":"XOF","NZ":"NZD","VC":"XCD","BZ":"BZD","CA":"CAD","CO":"COP","TC":"USD","CZ":"CZK","PG":"PGK","IL":"ILS","LK":"LKR","JE":"GBP","SA":"SAR","MW":"MWK","HU":"HUF","PE":"PEN","PT":"EUR","CD":"CDF","ZM":"ZMW","GP":"EUR","CK":"NZD","BB":"BBD","BS":"BSD","KW":"KWD","BN":"BND","SG":"SGD","LI":"CHF","BA":"BAM","HR":"EUR","EG":"EGP","SB":"SBD","AR":"ARS","MD":"MDL","JP":"JPY","BW":"BWP","GG":"GBP","SJ":"NOK","AS":"USD","NG":"NGN","TL":"USD","SX":"XCG","NR":"AUD","MK":"MKD","KP":"KPW","ER":"ERN","GF":"EUR","SR":"SRD","NO":"NOK","PY":"PYG","AI":"XCD","GH":"GHS","ZA":"ZAR","MG":"MGA","KH":"KHR","NE":"XOF","AE":"AED","GE":"GEL","GN":"GNF","RW":"RWF","SV":"USD","CR":"CRC","CG":"XAF","MA":"MAD","RO":"RON","AM":"AMD","LR":"LRD","NL":"EUR","BL":"EUR","FI":"EUR","IE":"EUR","RE":"EUR","ME":"EUR","SY":"SYP","LB":"LBP","BG":"EUR","SS":"SSP","SI":"EUR","HK":"HKD","TH":"THB","GA":"XAF","MV":"MVR","CU":"CUP","DM":"XCD","DZ":"DZD","PM":"EUR","PF":"XPF","PA":"PAB","EH":"MAD"}
let cache,refresh
export async function quote(country){
 const code=currency[country]||'USD'
 if(code==='USD')return {code,rate:1}
 if(!cache||cache.until<Date.now()){
 refresh??=fetch('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(4500)})
 .then(async res=>{
 if(!res.ok)throw Error()
 const data=await res.json()
 if(data.result!=='success'||data.base_code!=='USD')throw Error()
 cache={rates:data.rates,at:data.time_last_update_utc,until:Date.now()+86400000}
 }).catch(()=>{cache={...cache,until:Date.now()+3600000}}).finally(()=>{refresh=null})
 await refresh
 }
 const rate=cache?.rates?.[code]
 return Number.isFinite(rate)&&rate>0?{code,rate,at:cache.at}:{code,rate:null}
}
