export default {
  async fetch(request) {
    const url = new URL(request.url);
    const health = request.method === "GET" && (url.pathname === "/" || url.pathname === "/health");
    return Response.json(health ? {service:"mauro-lucy-payments",status:"ok",paymentsEnabled:false} : {error:"Not found"}, {status:health?200:404,headers:{"Cache-Control":"no-store"}});
  }
};
