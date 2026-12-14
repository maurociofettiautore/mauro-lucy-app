export const rentalPrices=Object.freeze({7:99,15:149,30:199,60:299});
export function rentalQuote(bookId,days,availableBooks){
 if(!Number.isInteger(bookId)||!Number.isInteger(days)||!Object.hasOwn(rentalPrices,days)||!availableBooks.has(bookId)) throw new Error("Rental unavailable");
 return {bookId,days,currency:"EUR",amount:(rentalPrices[days]/100).toFixed(2)};
}
export function rentalEntitlement({userId,quote,capture,now=Date.now()}){
 if(!userId||!capture?.id||capture.status!=="COMPLETED"||capture.amount?.currency_code!==quote.currency||capture.amount?.value!==quote.amount) throw new Error("Payment not verified");
 return {userId,bookId:quote.bookId,captureId:capture.id,startsAt:now,expiresAt:now+quote.days*86400000};
}
export function canRead(entitlement,userId,bookId,now=Date.now()){
 return Boolean(entitlement&&entitlement.userId===userId&&entitlement.bookId===bookId&&entitlement.startsAt<=now&&now<entitlement.expiresAt);
}
// Only call rentalEntitlement with a server-verified PayPal capture tied to a persisted order and authenticated user. Persist capture IDs uniquely before granting access.
