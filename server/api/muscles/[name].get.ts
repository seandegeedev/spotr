export default definePrivateHandler(async (event) => {
  const muscle = (await useProgress(event)).muscle(getRouterParam(event, 'name')!)
  if (!muscle) throw createError({ statusCode: 404, message: 'Muscle not found' })
  return muscle
})
