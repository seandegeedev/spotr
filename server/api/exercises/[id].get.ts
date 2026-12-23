export default definePrivateHandler(async (event) => {
  const exercise = (await useProgress(event)).exercise(getRouterParam(event, 'id')!)
  if (!exercise) throw createError({ statusCode: 404, message: 'Exercise not found' })
  return exercise
})
