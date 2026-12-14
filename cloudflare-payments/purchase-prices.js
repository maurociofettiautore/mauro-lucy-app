// Digital editions only. Amounts in EUR cents; not print prices.
export const purchasePrices=Object.freeze({0:499,1:549,2:649,3:749,4:599,5:699,6:849,7:899,8:449,9:399});
export function purchaseQuote(bookId,availableBooks){
 if(!Number.isInteger(bookId)||!Object.hasOwn(purchasePrices,bookId)||!availableBooks.has(bookId)) throw new Error("Purchase unavailable");
 return {bookId,currency:"EUR",amount:(purchasePrices[bookId]/100).toFixed(2)};
}
