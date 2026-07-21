
set -e

echo "Waiting for mongo1 to accept connections..."
until sudo docker exec mongo1 mongosh --quiet --eval "db.adminCommand('ping')" >/dev/null 2>&1; do
  sleep 2
done

echo "Initialising replica set rs0..."
sudo docker exec mongo1 mongosh --quiet --eval '
rs.initiate({
  _id: "rs0",
  members: [
    { _id: 0, host: "mongo1:27017", priority: 2 },
    { _id: 1, host: "mongo2:27017", priority: 1 },
    { _id: 2, host: "mongo3:27017", priority: 1 }
  ]
})
'

echo "Waiting for a PRIMARY to be elected..."
until sudo docker exec mongo1 mongosh --quiet --eval "rs.isMaster().ismaster" 2>/dev/null | grep -q true; do
  sleep 2
done

echo ""
echo "Replica set ready. Status:"
sudo docker exec mongo1 mongosh --quiet --eval "rs.status().members.forEach(m => print('  ' + m.name + '  ->  ' + m.stateStr))"

echo ""
echo "Now point the app at the replica set. In your .env set:"
echo '  MONGO_URI=mongodb://localhost:27017,localhost:27018,localhost:27019/cinestream?replicaSet=rs0'
echo ""
echo "Then: npm run seed && npm start"
